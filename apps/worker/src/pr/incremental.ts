import { touchedLines, type GithubPrFile } from '@codesage/github';

/** What is new in a pull request since the review last posted on it. */
export interface SinceLastReview {
  /** The commit that review was about. */
  sha: string;
  isNew: (path: string, line: number) => boolean;
  /** Whether anything in this file is new. */
  hasNew: (path: string) => boolean;
  /** "3-9, 14" for the prompt; empty when nothing in the file is new. */
  ranges: (path: string) => string;
}

function formatRanges(lines: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const start = lines[i]!;
    while (lines[i + 1] === lines[i]! + 1) i++;
    out.push(start === lines[i] ? `${start}` : `${start}-${lines[i]}`);
  }
  return out.join(', ');
}

/** `changes` is GitHub's comparison of the last reviewed commit with the current one: same head, so line numbers agree. */
export function sinceLastReview(sha: string, changes: GithubPrFile[]): SinceLastReview {
  // Without a patch (very large change) we can't tell which lines, so the whole file counts as new.
  const files = new Map(changes.map((f) => [f.filename, f.patch ? touchedLines(f.patch) : ('all' as const)]));
  return {
    sha,
    isNew: (path, line) => {
      const lines = files.get(path);
      return lines === 'all' || (lines?.has(line) ?? false);
    },
    hasNew: (path) => files.has(path),
    ranges: (path) => {
      const lines = files.get(path);
      if (!lines) return '';
      return lines === 'all' ? 'all' : formatRanges([...lines].sort((a, b) => a - b));
    },
  };
}
