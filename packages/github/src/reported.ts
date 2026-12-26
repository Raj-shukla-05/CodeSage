import type { GithubReviewComment } from './app';

/** A comment CodeSage already has on the pull request. */
export interface PostedComment {
  path: string;
  /** Where the comment sits in the current diff. GitHub moves it with the code; null once that code changed. */
  line: number | null;
  start_line?: number | null;
  body: string;
}

const FINGERPRINT = /<!-- codesage:fp=([0-9a-f]{12}) -->/;
const HEAD = /^\*\*(\w+) · (\w+): (.*)\*\*/;

/** Reads back the first line of a CodeSage comment: **High · Bug: Title**. */
export function commentHead(body: string): { severity: string; category: string; title: string } | null {
  const m = HEAD.exec(body);
  return m && { severity: m[1].toLowerCase(), category: m[2].toLowerCase(), title: m[3] };
}

/**
 * Has this problem been commented on before? The AI words the same problem
 * differently on every run, so the place and the kind of problem decide, not the
 * title. Ranges match when they start or end on the same line, because the AI
 * also varies how many lines it quotes.
 */
export function isAlreadyReported(comment: GithubReviewComment, posted: PostedComment[]): boolean {
  const fingerprint = FINGERPRINT.exec(comment.body)?.[1];
  const category = commentHead(comment.body)?.category;
  const start = comment.start_line ?? comment.line;
  return posted.some((p) => {
    if (fingerprint && FINGERPRINT.exec(p.body)?.[1] === fingerprint) return true;
    if (p.line === null || p.path !== comment.path || !category || commentHead(p.body)?.category !== category) return false;
    return p.line === comment.line || (p.start_line ?? p.line) === start;
  });
}
