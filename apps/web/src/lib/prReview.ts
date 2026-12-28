/** Pure helpers for showing pull request reviews, unit-tested in test/prReview.test.ts. */
import type { Issue, Severity } from '@/types';
import { languageName } from './statsMath';

export interface ReviewOrigin {
  language: string;
  repoFullName?: string | null;
  prNumber?: number | null;
}

/** What a review is called in lists: "acme/api #12" for a pull request, else the language. */
export const reviewLabel = (r: ReviewOrigin) => (r.repoFullName && r.prNumber ? `${r.repoFullName} #${r.prNumber}` : languageName(r.language));

/** Same for the search boxes: matches the label or the language. */
export const matchesReview = (r: ReviewOrigin, term: string) => reviewLabel(r).toLowerCase().includes(term.trim().toLowerCase());

/** Stored PR descriptions start with "path:line ", which the page already shows. */
export function issueText(i: Pick<Issue, 'description' | 'path' | 'line'>): string {
  const prefix = `${i.path}:${i.line} `;
  return i.path && i.description.startsWith(prefix) ? i.description.slice(prefix.length) : i.description;
}

export interface TextPart {
  kind: 'text' | 'code' | 'link';
  text: string;
}

/**
 * Splits review text into plain text, `code` and links. Only links to the public database
 * of security holes count: an AI can be talked into writing any other address.
 */
export const textParts = (text: string): TextPart[] =>
  text
    .split(/(`[^`]+`|https:\/\/osv\.dev\/vulnerability\/[\w-]+)/)
    .filter(Boolean)
    .map((part) => {
      if (/^`[^`]+`$/.test(part)) return { kind: 'code', text: part.slice(1, -1) };
      return { kind: /^https:\/\/osv\.dev\/vulnerability\/[\w-]+$/.test(part) ? 'link' : 'text', text: part };
    });

const SEVERITIES: Severity[] = ['critical', 'high', 'medium', 'low'];
const rank = (s: Severity) => (SEVERITIES.includes(s) ? SEVERITIES.indexOf(s) : SEVERITIES.length);

/** Severities that occur, worst first. */
export const severityCounts = (issues: Issue[]) =>
  SEVERITIES.map((severity) => ({ severity, count: issues.filter((i) => i.severity === severity).length })).filter((c) => c.count > 0);

/**
 * Issues per file: the file with the worst issue first, then top to bottom inside each file.
 * Equally bad files keep the order of the saved list, where the worker puts leaked passwords first.
 */
export function issuesByFile(issues: Issue[]): { path: string; issues: Issue[] }[] {
  const files = new Map<string, Issue[]>();
  for (const i of issues) {
    const path = i.path ?? 'Other';
    files.set(path, [...(files.get(path) ?? []), i]);
  }
  const worst = (list: Issue[]) => Math.min(...list.map((i) => rank(i.severity)));
  return [...files]
    .map(([path, list]) => ({ path, issues: [...list].sort((a, b) => (a.line ?? 0) - (b.line ?? 0)) }))
    .sort((a, b) => worst(a.issues) - worst(b.issues));
}

export interface DiffRow {
  kind: 'add' | 'del' | 'ctx' | 'hunk';
  /** New-file line number; null for removed lines and hunk headers. */
  line: number | null;
  text: string;
}

/**
 * Reads the diff text the worker saved: "--- path" per file, then lines written by
 * numberPatch in @codesage/github ("12 + added", "12   context", "    - removed").
 */
export function parseSavedDiff(text: string): { path: string; rows: DiffRow[] }[] {
  const files: { path: string; rows: DiffRow[] }[] = [];
  for (const raw of text.split('\n')) {
    if (raw.startsWith('--- ')) {
      files.push({ path: raw.slice(4), rows: [] });
      continue;
    }
    const rows = files.at(-1)?.rows;
    if (!rows) continue;
    const numbered = /^(\d+) ([+ ]) (.*)$/.exec(raw);
    if (numbered) rows.push({ kind: numbered[2] === '+' ? 'add' : 'ctx', line: Number(numbered[1]), text: numbered[3] });
    else if (raw.startsWith('    - ')) rows.push({ kind: 'del', line: null, text: raw.slice(6) });
    else if (raw.startsWith('@@')) rows.push({ kind: 'hunk', line: null, text: raw });
  }
  return files;
}
