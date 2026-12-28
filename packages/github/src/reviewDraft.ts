import { GithubError, type GithubReviewComment } from './app';
import { commentHead, isAlreadyReported, type PostedComment } from './reported';

/** What to do with a finished pull request review. */
export const REVIEW_MODES = ['preview', 'auto'] as const;
export type ReviewMode = (typeof REVIEW_MODES)[number];

export interface CheckResult {
  conclusion: 'success' | 'neutral' | 'failure';
  title: string;
  summary: string;
  detailsUrl?: string;
}

/** A finished review exactly as it goes to GitHub. Saved with previews so Publish never re-runs the AI. */
export interface ReviewDraft {
  repositoryId: number;
  headSha: string;
  body: string;
  /** Used without inline comments when GitHub refuses a comment position. */
  fallbackBody: string;
  comments: GithubReviewComment[];
  check: CheckResult;
  /** Problems left out because an earlier review already commented on them. */
  alreadyReported?: number;
  /** Severities of problems that are only in the summary, such as vulnerable packages. They count, but have no comment. */
  listed?: string[];
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function severityCounts(severities: string[]): string {
  return ['critical', 'high', 'medium', 'low']
    .map((s) => [s, severities.filter((x) => x === s).length] as const)
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${n} ${s}`)
    .join(', ');
}

/** The summary line that says how many problems this review posts. */
export function issuesHeadline(severities: string[], alreadyReported: number): string {
  const n = severities.length;
  if (!alreadyReported) return n ? `**${plural(n, 'issue')} found** (${severityCounts(severities)}).` : '**No issues found** in the changed lines.';
  const earlier = `${plural(alreadyReported, 'issue')} already reported on an earlier commit.`;
  return n ? `**${plural(n, 'new issue')} found** (${severityCounts(severities)}). ${earlier}` : `**No new issues found.** ${earlier}`;
}

/** Title and conclusion of the CodeSage check. Problems reported earlier still count against a green check. */
export function issuesCheck(severities: string[], alreadyReported: number): Pick<CheckResult, 'conclusion' | 'title'> {
  const n = severities.length;
  if (!alreadyReported) return n ? { conclusion: 'neutral', title: `${plural(n, 'issue')} found (${severityCounts(severities)})` } : { conclusion: 'success', title: 'No issues found' };
  const earlier = `${alreadyReported} already reported`;
  return { conclusion: 'neutral', title: n ? `${plural(n, 'new issue')} found (${severityCounts(severities)}), ${earlier}` : `No new issues, ${earlier}` };
}

/** One line of the issue list used when comments can't be placed on the diff. */
export const issueLinePrefix = (severity: string, path: string, line: number, title: string) =>
  `- **${severity[0].toUpperCase()}${severity.slice(1)}** \`${path}:${line}\` ${title}:`;

/** Takes out comments that reached the pull request after the draft was saved, and corrects the counts to match. */
export function withoutReported(draft: ReviewDraft, posted: PostedComment[]): ReviewDraft {
  const comments = draft.comments.filter((c) => !isAlreadyReported(c, posted));
  if (comments.length === draft.comments.length) return draft;
  const severities = (cs: GithubReviewComment[]) => [...cs.map((c) => commentHead(c.body)?.severity ?? ''), ...(draft.listed ?? [])];
  const before = draft.alreadyReported ?? 0;
  const alreadyReported = before + draft.comments.length - comments.length;
  const recount = (body: string) => body.replace(issuesHeadline(severities(draft.comments), before), () => issuesHeadline(severities(comments), alreadyReported));

  const dropped = draft.comments
    .filter((c) => !comments.includes(c))
    .flatMap((c) => {
      const head = commentHead(c.body);
      return head ? [issueLinePrefix(head.severity, c.path, c.start_line ?? c.line, head.title)] : [];
    });
  const fallback = recount(draft.fallbackBody)
    .split('\n')
    .filter((l) => !dropped.some((prefix) => l.startsWith(prefix)))
    .join('\n');
  return {
    ...draft,
    comments,
    alreadyReported,
    body: recount(draft.body),
    fallbackBody: comments.length ? fallback : fallback.replace('\n### Issues\n', ''),
    check: { ...draft.check, ...issuesCheck(severities(comments), alreadyReported) },
  };
}

/** Hidden in the summary, so a review that reached GitHub can be recognised later. */
export const reviewMarker = (reviewId: string) => `<!-- codesage:review=${reviewId} -->`;

type CreateReview = (review: { commit_id: string; body: string; comments: GithubReviewComment[] }) => Promise<{ html_url: string }>;

/** Posts a draft as one review. 422 = GitHub refused a comment position: list the issues in the summary instead. */
export async function postDraft(draft: ReviewDraft, createReview: CreateReview, onFallback?: (err: GithubError) => void): Promise<string> {
  try {
    return (await createReview({ commit_id: draft.headSha, body: draft.body, comments: draft.comments })).html_url;
  } catch (err) {
    if (!(err instanceof GithubError && err.status === 422) || draft.comments.length === 0) throw err;
    onFallback?.(err);
    return (await createReview({ commit_id: draft.headSha, body: draft.fallbackBody, comments: [] })).html_url;
  }
}
