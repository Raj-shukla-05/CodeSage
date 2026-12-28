import { reviewPullRequest, type AiCall, type PrFinding, type PrReviewInput, type ResolvedModel } from '@codesage/ai';
import type { ReviewDraft } from '@codesage/github';
import type { Logger } from '@codesage/logger';
import { processPullRequest, type PrDeps } from '../src/pr/processPullRequest';
import type { EvalCase } from './cases';
import { scoreCase, toComment, type CaseScore, type Comment } from './score';

const HEAD = 'a'.repeat(40);
const LAST_REVIEWED = 'b'.repeat(40);

export interface CaseRun {
  score: CaseScore;
  /** Everything the AI reported, and what would be posted. */
  found: PrFinding[];
  posted: Comment[];
  /** What the AI was asked; null when there was nothing to review. */
  input: PrReviewInput | null;
  costUsd: number | null;
}

const never = async (): Promise<never> => {
  throw new Error('evals must not write to GitHub');
};

/** Runs the real pull request job in preview mode; only GitHub, the database and notifications are faked. */
export async function runCase(c: EvalCase, model: ResolvedModel, log: Logger, review: typeof reviewPullRequest = reviewPullRequest): Promise<CaseRun> {
  let found: PrFinding[] = [];
  let asked: PrReviewInput | null = null;
  let saved: Record<string, unknown> = {};
  const calls: AiCall[] = [];
  const deps: PrDeps = {
    loadInstallation: async () => ({ organizationId: 'eval', installedById: null, suspended: false }),
    loadRepository: async () => ({ private: false, reviewMode: 'preview' }),
    loadPreferences: async () => null,
    upsertReview: async () => ({ id: `eval-${c.id}`, status: 'queued' }),
    updateReview: async (_id, data) => {
      saved = { ...saved, ...data };
    },
    lastPostedSha: async () => (c.changes ? LAST_REVIEWED : null),
    github: {
      pullRequestHead: async () => HEAD,
      changesSince: async () => c.changes,
      repoFile: async () => (c.strictness ? `strictness: ${c.strictness}\n` : null),
      pullRequestFiles: async () => c.files,
      ownReviewComments: async () => [],
      createReview: never,
      createCheckRun: never,
      completeCheckRun: never,
    },
    runReview: async (input, opts) => {
      asked = input;
      // One model and no second opinion, so a score belongs to one model.
      const result = await review(input, { ...opts, models: [model], escalation: null });
      found = result.object.findings;
      return result;
    },
    saveCall: async (call) => calls.push(call),
    notify: async () => undefined,
    log,
  };
  await processPullRequest(
    `eval-${c.id}`,
    { installationId: 1, repositoryId: 1, repoFullName: 'eval/repo', number: 1, headSha: HEAD, baseSha: 'c'.repeat(40), title: c.title, authorLogin: 'eval', action: 'opened', deliveryId: 'eval' },
    { number: 1, max: 1, nextDelayMs: 0 },
    deps,
  );

  // Both lists come from the same kept findings, in the same order.
  const draft = saved.githubDraft as ReviewDraft;
  const issues = saved.detectedIssues as { type: Comment['category']; severity: Comment['severity']; description: string }[];
  const posted = draft.comments.map((g, i): Comment => {
    const text = issues[i]!.description.replace(/^\S+:\d+ /, '');
    return { path: g.path, line: g.start_line ?? g.line, endLine: g.line, severity: issues[i]!.severity, category: issues[i]!.type, title: text.split('. ')[0]!, text };
  });
  const costs = calls.map((x) => x.costUsd);
  return {
    score: scoreCase(c, found.map(toComment), posted),
    found,
    posted,
    input: asked,
    costUsd: costs.includes(null) ? null : costs.reduce<number>((a, b) => a + b!, 0),
  };
}
