import type { AiCall, ReviewPreferences, ReviewResult } from '@codesage/ai';
import { SAYS_SECRET } from '@codesage/github';
import type { ReviewEvent } from '@codesage/queue';
import type { Logger } from '@codesage/logger';
import { reviewDoneNotification, reviewFailedNotification, type NotificationInput } from '@codesage/notify';

/** Everything the job needs, passed in so tests can fake it. */
export interface ReviewDeps {
  loadReview: (id: string) => Promise<{ id: string; status: string; originalCode: string; language: string; organizationId: string; userId: string | null; detectedIssues: unknown } | null>;
  /** The workspace's review preferences (null = defaults) */
  loadPreferences: (organizationId: string) => Promise<ReviewPreferences | null>;
  updateReview: (id: string, data: Record<string, unknown>) => Promise<unknown>;
  runReview: (code: string, language: string, preferences: ReviewPreferences | null, onCall: (call: AiCall) => Promise<void>) => Promise<ReviewResult>;
  /** Saves what one AI call used and cost */
  saveCall: (call: AiCall, review: { id: string; organizationId: string }) => Promise<unknown>;
  publish: (id: string, event: ReviewEvent) => Promise<unknown>;
  /** Saves + delivers a notification to the person who ran the review */
  notify: (n: NotificationInput) => Promise<unknown>;
  log: Logger;
}

export interface Attempt {
  /** 1-based number of this attempt */
  number: number;
  max: number;
  /** Wait before the next attempt if this one fails */
  nextDelayMs: number;
}

/** Errors that a retry can't fix (bad setup), so we stop immediately. */
export const isPermanent = (err: unknown) =>
  err instanceof Error && /no ai provider is configured/i.test(err.message);

export class PermanentReviewError extends Error {}

/** Saves an AI call; losing one must never fail the review. */
export async function recordCall(
  deps: { saveCall: (call: AiCall, review: { id: string; organizationId: string }) => Promise<unknown>; log: Logger },
  call: AiCall,
  review: { id: string; organizationId: string },
) {
  if (call.outcome !== 'ok') deps.log.warn({ reviewId: review.id, provider: call.provider, model: call.model, reason: call.detail }, call.outcome === 'poor' ? 'ai answer was poor' : 'ai call failed');
  await deps.saveCall(call, review).catch((err: unknown) =>
    deps.log.error({ reviewId: review.id, err: err instanceof Error ? err.message : String(err) }, 'could not save ai call'),
  );
}

/** Notifies the reviewer; a notification problem must never fail the review. */
async function tellReviewer(deps: ReviewDeps, review: { userId: string | null; organizationId: string }, n: Omit<NotificationInput, 'userId' | 'organizationId'>) {
  if (!review.userId) return; // account deleted
  await deps.notify({ ...n, userId: review.userId, organizationId: review.organizationId }).catch((err: unknown) =>
    deps.log.warn({ err: err instanceof Error ? err.message : String(err) }, 'could not create notification'),
  );
}

type FoundIssue = ReviewResult['review']['detectedIssues'][number] & { endLine?: number };

/** How far off an AI's line number may be. */
const NEAR = 2;

/** Passwords found before the AI ran come first; the AI's own words about the same ones are left out. */
export function mergeIssues(saved: unknown, fromAi: ReviewResult['review']['detectedIssues']): FoundIssue[] {
  const secrets = Array.isArray(saved) ? (saved as FoundIssue[]) : [];
  const repeats = (i: FoundIssue) =>
    i.type === 'security' &&
    SAYS_SECRET.test(`${i.description} ${i.recommendation}`) &&
    secrets.some((s) => i.line === null || (s.line !== null && i.line >= s.line - NEAR && i.line <= (s.endLine ?? s.line) + NEAR));
  return [...secrets, ...fromAi.filter((i) => !repeats(i))];
}

/**
 * Runs one review job: queued → running → done, or failed after the last
 * attempt. Safe to run twice for the same review (finished reviews are skipped).
 */
export async function processReview(reviewId: string, attempt: Attempt, deps: ReviewDeps): Promise<'done' | 'skipped'> {
  const { log } = deps;
  const review = await deps.loadReview(reviewId);
  if (!review) {
    log.warn({ reviewId }, 'review no longer exists, skipping');
    return 'skipped';
  }
  if (review.status === 'done' || review.status === 'failed') {
    log.info({ reviewId, status: review.status }, 'review already finished, skipping');
    return 'skipped';
  }

  await deps.updateReview(reviewId, { status: 'running', startedAt: new Date(), attempts: attempt.number, error: null });
  await deps.publish(reviewId, {
    status: 'running',
    message: attempt.number > 1 ? `Analyzing your code (attempt ${attempt.number} of ${attempt.max})…` : 'Analyzing your code…',
  });
  log.info({ reviewId, attempt: attempt.number, language: review.language }, 'review started');

  try {
    const preferences = await deps.loadPreferences(review.organizationId);
    const result = await deps.runReview(review.originalCode, review.language, preferences, (call) => recordCall(deps, call, review));
    const issues = mergeIssues(review.detectedIssues, result.review.detectedIssues);
    await deps.updateReview(reviewId, {
      status: 'done',
      finishedAt: new Date(),
      improvedCode: result.review.improvedCode,
      explanation: result.review.explanation,
      detectedIssues: issues,
      suggestions: result.review.suggestions,
      provider: result.provider,
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      durationMs: result.durationMs,
      cached: result.cached,
    });
    await deps.publish(reviewId, { status: 'done', message: `Found ${issues.length} issue(s).` });
    await tellReviewer(deps, review, reviewDoneNotification(reviewId, review.language, issues));
    log.info(
      { reviewId, provider: result.provider, model: result.model, ms: result.durationMs, cached: result.cached, issues: issues.length },
      'review done',
    );
    return 'done';
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const permanent = isPermanent(err);
    const last = permanent || attempt.number >= attempt.max;
    log.error({ reviewId, attempt: attempt.number, permanent, err: message }, last ? 'review failed' : 'review attempt failed, will retry');

    if (last) {
      const userMessage = permanent
        ? 'The review service isn’t configured right now. Please try again later.'
        : 'The AI providers are busy or unavailable right now. Please try again in a few minutes.';
      await deps.updateReview(reviewId, { status: 'failed', finishedAt: new Date(), error: userMessage });
      await deps.publish(reviewId, { status: 'failed', message: userMessage });
      await tellReviewer(deps, review, reviewFailedNotification(reviewId, review.language, userMessage));
      throw permanent ? new PermanentReviewError(message) : err;
    }

    await deps.updateReview(reviewId, { status: 'queued' });
    await deps.publish(reviewId, {
      status: 'queued',
      message: `AI provider busy. Retrying in ${Math.round(attempt.nextDelayMs / 1000)}s…`,
      retryInMs: attempt.nextDelayMs,
    });
    throw err; // BullMQ schedules the retry
  }
}
