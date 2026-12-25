import { z } from 'zod';
import { extractFingerprints, postDraft, reviewMarker, type GithubApp, type ReviewDraft } from '@codesage/github';

const draftSchema: z.ZodType<ReviewDraft> = z.object({
  repositoryId: z.number().int(),
  headSha: z.string().min(1),
  body: z.string(),
  fallbackBody: z.string(),
  comments: z.array(
    z.object({
      path: z.string(),
      line: z.number().int(),
      side: z.literal('RIGHT'),
      start_line: z.number().int().optional(),
      start_side: z.literal('RIGHT').optional(),
      body: z.string(),
    }),
  ),
  check: z.object({ conclusion: z.enum(['success', 'neutral', 'failure']), title: z.string(), summary: z.string(), detailsUrl: z.string().optional() }),
});

export interface PublishDeps {
  /** The repository's current name and installation, or null if this workspace no longer has it. */
  loadTarget: (repositoryId: number, organizationId: string) => Promise<{ installationId: number; repo: string; suspended: boolean } | null>;
  /** Atomically moves preview -> publishing. False when someone else got there first. */
  claim: (reviewId: string) => Promise<boolean>;
  /** Back to preview after a failure, so it can be tried again. */
  release: (reviewId: string) => Promise<unknown>;
  markPublished: (reviewId: string, githubUrl: string) => Promise<unknown>;
  github: Pick<GithubApp, 'pullRequestHead' | 'ownReviews' | 'ownReviewComments' | 'createReview' | 'createCheckRun' | 'completeCheckRun'>;
  log: { info: (o: object, m: string) => void; warn: (o: object, m: string) => void; error: (o: object, m: string) => void };
}

export interface PublishableReview {
  id: string;
  organizationId: string;
  prNumber: number | null;
  publishState: string | null;
  githubUrl: string | null;
  githubDraft: unknown;
}

export type PublishResult = { ok: true; githubUrl: string } | { ok: false; status: number; error: string; code?: 'outdated' };

const fail = (status: number, error: string, code?: 'outdated'): PublishResult => ({ ok: false, status, error, ...(code ? { code } : {}) });
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Posts a previewed review on its pull request. Safe against double clicks (the
 * claim) and against lost answers (the marker finds a review that did reach GitHub).
 */
export async function publishReview(review: PublishableReview, opts: { allowOutdated: boolean }, deps: PublishDeps): Promise<PublishResult> {
  const { github: gh, log } = deps;
  if (review.publishState === 'published' && review.githubUrl) return { ok: true, githubUrl: review.githubUrl };
  const parsed = draftSchema.safeParse(review.githubDraft);
  if (!review.publishState || !review.prNumber || !parsed.success) return fail(409, 'This review has nothing to publish.');
  const draft = parsed.data;
  const number = review.prNumber;

  const target = await deps.loadTarget(draft.repositoryId, review.organizationId);
  if (!target) return fail(409, 'This repository isn’t connected to the workspace any more. Reconnect it, then publish.');
  if (target.suspended) return fail(409, 'The CodeSage app is suspended on GitHub. Resume it there, then publish.');
  const { installationId, repo } = target;

  if (!opts.allowOutdated) {
    try {
      const head = await gh.pullRequestHead(installationId, repo, number);
      if (head !== draft.headSha) return fail(409, 'The pull request has newer commits than this review.', 'outdated');
    } catch (err) {
      log.warn({ reviewId: review.id, err: message(err) }, 'could not read the pull request before publishing');
      return fail(502, 'Couldn’t reach the pull request on GitHub. Nothing was posted; please try again.');
    }
  }

  if (!(await deps.claim(review.id))) return fail(409, 'This review is already being published. Refresh in a moment.');

  let githubUrl: string;
  try {
    const marker = reviewMarker(review.id);
    const earlier = (await gh.ownReviews(installationId, repo, number)).find((r) => r.body.includes(marker));
    if (earlier) {
      githubUrl = earlier.html_url;
    } else {
      // Another review of this PR may have been published since the preview was made.
      const posted = extractFingerprints(await gh.ownReviewComments(installationId, repo, number));
      const comments = draft.comments.filter((c) => ![...extractFingerprints([c.body])].some((fp) => posted.has(fp)));
      githubUrl = await postDraft({ ...draft, comments }, (r) => gh.createReview(installationId, repo, number, r), (err) =>
        log.warn({ reviewId: review.id, err: err.message }, 'inline comments rejected, posting summary only'),
      );
    }
    await deps.markPublished(review.id, githubUrl);
  } catch (err) {
    log.error({ reviewId: review.id, err: message(err) }, 'publishing the review failed');
    await deps.release(review.id).catch((e) => log.error({ reviewId: review.id, err: message(e) }, 'could not release the preview'));
    return fail(502, 'GitHub didn’t confirm the review. Your preview is safe; please try again.');
  }

  // The review is up; a failing Check must not report it as an error.
  try {
    const { detailsUrl, ...result } = draft.check;
    const checkId = await gh.createCheckRun(installationId, repo, draft.headSha, 'CodeSage');
    await gh.completeCheckRun(installationId, repo, checkId, { ...result, detailsUrl });
  } catch (err) {
    log.warn({ reviewId: review.id, err: message(err) }, 'could not add the check run');
  }
  return { ok: true, githubUrl };
}
