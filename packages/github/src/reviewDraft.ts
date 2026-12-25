import { GithubError, type GithubReviewComment } from './app';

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
}

const FINGERPRINT = /<!-- codesage:fp=([0-9a-f]{12}) -->/g;

/** Fingerprints hidden in comments CodeSage posted earlier. */
export function extractFingerprints(bodies: string[]): Set<string> {
  const out = new Set<string>();
  for (const b of bodies) for (const m of b.matchAll(FINGERPRINT)) out.add(m[1]);
  return out;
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
