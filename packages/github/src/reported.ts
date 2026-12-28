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
/** On comments made by a scanner. */
export const SCAN_MARK = '<!-- codesage:scan -->';
const HEAD = /^\*\*(\w+) · (\w+): (.*)\*\*/;

/** Reads back the first line of a CodeSage comment: **High · Bug: Title**. */
export function commentHead(body: string): { severity: string; category: string; title: string } | null {
  const m = HEAD.exec(body);
  return m && { severity: m[1].toLowerCase(), category: m[2].toLowerCase(), title: m[3] };
}

/** Longest range (in lines) that counts as a repeat just because one lies inside the other: a longer one could hide a different problem. */
const MAX_NESTED_LINES = 5;

/**
 * Has this problem been commented on before? The AI words the same problem
 * differently on every run, so the place and the kind of problem decide, not the
 * title. The AI also varies how many lines it quotes, so ranges match when they
 * start or end on the same line, or when one lies inside the other and both are short.
 *
 * A scanner always words a problem the same way, so there only the fingerprint counts:
 * a leaked key must not go unnoticed because an AI comment is on the same line.
 */
export function isAlreadyReported(comment: GithubReviewComment, posted: PostedComment[]): boolean {
  const fingerprint = FINGERPRINT.exec(comment.body)?.[1];
  const category = commentHead(comment.body)?.category;
  const start = comment.start_line ?? comment.line;
  const scan = comment.body.includes(SCAN_MARK);
  return posted.some((p) => {
    if (fingerprint && FINGERPRINT.exec(p.body)?.[1] === fingerprint) return true;
    if (scan || p.body.includes(SCAN_MARK)) return false;
    if (p.line === null || p.path !== comment.path || !category || commentHead(p.body)?.category !== category) return false;
    const postedStart = p.start_line ?? p.line;
    if (p.line === comment.line || postedStart === start) return true;
    const nested = (start < postedStart && comment.line > p.line) || (postedStart < start && p.line > comment.line);
    return nested && Math.max(comment.line - start, p.line - postedStart) < MAX_NESTED_LINES;
  });
}
