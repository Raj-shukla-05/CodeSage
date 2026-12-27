/** Pure helpers for dashboard numbers (no database), unit-tested in test/statsMath.test.ts. */

/** Thumbs up and down on the comments CodeSage posted on GitHub. */
export interface CommentFeedback { comments: number; up: number; down: number }

/** "Feedback on 12 GitHub comments: 5 useful, 1 not useful"; empty when nothing was posted. */
export function feedbackLabel({ comments, up, down }: CommentFeedback): string {
  if (comments === 0) return '';
  const votes = up + down === 0 ? 'none yet' : `${up} useful, ${down} not useful`;
  return `Feedback on ${comments} GitHub comment${comments === 1 ? '' : 's'}: ${votes}`;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Percent change from `previous` to `current`, rounded to 1 decimal.
 * Null when there's nothing to compare against (previous period was 0).
 */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export interface Issue {
  severity?: string;
  type?: string;
  description?: string;
}

export const isSerious = (i: Issue) => i.severity === 'critical' || i.severity === 'high';

/** Reads the stored issue list defensively (old or malformed rows → empty list). */
export function asIssues(value: unknown): Issue[] {
  return Array.isArray(value) ? (value as Issue[]) : [];
}

/** "3 issues" / "1 issue" / "No issues" */
export const issueLabel = (n: number) => (n === 0 ? 'No issues' : `${n} issue${n === 1 ? '' : 's'}`);

/** Display name for a language id ("cpp" → "C++"). */
const LANGUAGE_NAMES: Record<string, string> = {
  javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', java: 'Java', cpp: 'C++', csharp: 'C#',
  go: 'Go', rust: 'Rust', php: 'PHP', ruby: 'Ruby', html: 'HTML', css: 'CSS', sql: 'SQL',
};
export const languageName = (id: string) => LANGUAGE_NAMES[id] ?? id;

/** "just now", "5 minutes ago", "3 hours ago", "Yesterday", "4 days ago", then a date. */
export function timeAgo(iso: string | Date, now = new Date()): string {
  const t = typeof iso === 'string' ? new Date(iso) : iso;
  const s = Math.max(0, Math.round((now.getTime() - t.getTime()) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  return t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** "8.1s", "1m 12s", "—" for zero */
export function formatDuration(ms: number): string {
  if (!ms) return '—';
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  return `${m}m ${Math.round((ms % 60_000) / 1000)}s`;
}
