import { applyVerdicts, reviewPullRequest, type AiCall, type Judged, type PrFinding, type ResolvedModel } from '@codesage/ai';
import type { ReviewDraft } from '@codesage/github';
import type { Logger } from '@codesage/logger';
import { processPullRequest, type PrDeps } from '../src/pr/processPullRequest';
import { findRelatedCode } from '../src/code/related';
import { lintText } from '../src/pr/linters';
import type { SecondReviewer } from '../src/pr/secondReviewer';
import type { EvalCase } from './cases';
import { scoreCase, toComment, type CaseScore, type Comment } from './score';

const HEAD = 'a'.repeat(40);
const LAST_REVIEWED = 'b'.repeat(40);

export interface CaseRun {
  score: CaseScore;
  /** What would be posted. */
  posted: Comment[];
  /** With a second reviewer: what the main model decided about its reports. */
  judged: Judged[];
  costUsd: number | null;
}

const never = async (): Promise<never> => {
  throw new Error('evals must not write to GitHub');
};

/** Runs the real pull request job in preview mode; only GitHub, the database and notifications are faked. */
export async function runCase(c: EvalCase, model: ResolvedModel, log: Logger, { review = reviewPullRequest, second = null, context = true }: { review?: typeof reviewPullRequest; second?: SecondReviewer | null; /** Show code from unchanged files. */ context?: boolean } = {}): Promise<CaseRun> {
  let found: Omit<PrFinding, 'evidence' | 'suggestion'>[] = [];
  let judged: Judged[] = [];
  // The job goes on without the second reviewer when it fails; a score must not hide that.
  let failure: { err: unknown } | null = null;
  const orFail = async <T>(work: Promise<T>): Promise<T> => {
    try {
      return await work;
    } catch (err) {
      failure = { err };
      throw err;
    }
  };
  let saved: Record<string, unknown> = {};
  const calls: AiCall[] = [];
  const deps: PrDeps = {
    loadInstallation: async () => ({ organizationId: 'eval', installedById: null, suspended: false }),
    loadRepository: async () => ({ private: false, reviewMode: 'preview', secondReviewer: second !== null }),
    loadPreferences: async () => null,
    upsertReview: async () => ({ id: `eval-${c.id}`, status: 'queued' }),
    updateReview: async (_id, data) => {
      saved = { ...saved, ...data };
    },
    lastPostedSha: async () => (c.changes ? LAST_REVIEWED : null),
    github: {
      isPrivate: async () => false,
      pullRequestHead: async () => HEAD,
      // The test pull requests change no lock files.
      mergeBase: never,
      fileAt: async (_i, _r, path) => c.after.get(path) ?? null,
      changesSince: async () => c.changes,
      repoArchive: async () => new Uint8Array(),
      repoFile: async () => (c.strictness ? `strictness: ${c.strictness}\n` : null),
      pullRequestFiles: async () => c.files,
      ownReviewComments: async () => [],
      createReview: never,
      createCheckRun: never,
      completeCheckRun: never,
    },
    runReview: async (input, opts) => {
      // One model and no second opinion, so a score belongs to one model.
      const result = await review(input, { ...opts, models: [model], escalation: null });
      found = result.object.findings;
      return result;
    },
    secondReviewer: second && {
      ...second,
      review: (input, opts) => orFail(second.review(input, opts)),
      judge: async (input, made, reports, onCall) => {
        const verdicts = await orFail(second.judge(input, made, reports, onCall));
        const result = applyVerdicts(reports, verdicts);
        judged = result.judged;
        found = [...found, ...result.approved];
        return verdicts;
      },
    },
    findAdvisories: never,
    // The same search as in production; only the packing and unpacking is left out.
    analyse: async ({ changed, changedPaths }) => (context ? findRelatedCode(c.after, changed, { changedPaths }) : []),
    lint: async (files) => files.map((f) => lintText(f.path, f.text)),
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
  if (failure) throw (failure as { err: unknown }).err;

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
    posted,
    judged,
    costUsd: costs.includes(null) ? null : costs.reduce<number>((a, b) => a + b!, 0),
  };
}
