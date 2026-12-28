import { issueLinePrefix, issuesHeadline, SCAN_MARK, type GithubReviewComment } from '@codesage/github';
import type { GatedFinding } from './gate';
import type { SkipReason } from './files';
import type { ListedPackage } from './packages';
import type { ScanFinding } from './scan';

const SEVERITY = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' } as const;
const CATEGORY = { bug: 'Bug', security: 'Security', performance: 'Performance', maintainability: 'Maintainability' } as const;
const SKIP_TEXT: Record<SkipReason, string> = {
  deleted: 'deleted',
  no_diff: 'no text diff',
  lockfile: 'lockfile',
  generated: 'generated',
  binary_or_asset: 'binary/asset',
  too_large: 'diff too large',
  over_limit: 'over the per-PR limit',
  ignored: 'ignored in .codesage.yml',
};

export function commentBody(f: GatedFinding | ScanFinding): string {
  const parts = [`**${SEVERITY[f.severity]} · ${CATEGORY[f.category]}: ${f.title}**`, '', f.explanation];
  if (f.suggestion && f.manualFix) parts.push('', 'Suggested fix (apply by hand, it may change nearby lines too):', '', '```', f.suggestion, '```');
  else if (f.suggestion) parts.push('', '```suggestion', f.suggestion, '```');
  parts.push('', `<!-- codesage:fp=${f.fingerprint} -->`);
  if ('scanner' in f) parts.push(SCAN_MARK);
  return parts.join('\n');
}

export function toReviewComment(f: GatedFinding | ScanFinding): GithubReviewComment {
  const multi = f.endLine > f.line;
  return {
    path: f.path,
    line: f.endLine,
    side: 'RIGHT',
    ...(multi ? { start_line: f.line, start_side: 'RIGHT' as const } : {}),
    body: commentBody(f),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export interface NotesInput {
  reviewedFiles: number;
  skipped: { filename: string; reason: SkipReason }[];
  filteredOut?: number;
  overCap?: number;
  /** Repeated reviews: the commit reviewed last, and smaller findings left out because they are about older code */
  since?: string;
  oldCode?: number;
  /** Extra lines, e.g. about .codesage.yml */
  extra?: string[];
}

/** What was and wasn't looked at. Shown on GitHub and on the review page, so nothing is left out silently. */
export function reviewNotes(n: NotesInput): string[] {
  const notes = [`Files reviewed: ${n.reviewedFiles}`];
  if (n.since) notes.push(`Looked mainly at what changed since \`${n.since.slice(0, 7)}\`; in older code only high and critical issues are reported`);
  if (n.skipped.length) {
    const shown = n.skipped.slice(0, 10).map((f) => `\`${f.filename}\` (${SKIP_TEXT[f.reason]})`);
    notes.push(`Skipped: ${shown.join(', ')}${n.skipped.length > 10 ? ` and ${n.skipped.length - 10} more` : ''}`);
  }
  if (n.oldCode) notes.push(`${plural(n.oldCode, 'smaller issue')} in older code not shown`);
  if (n.overCap) notes.push(`${plural(n.overCap, 'lower-priority issue')} not shown (comment limit)`);
  if (n.filteredOut) notes.push(`${plural(n.filteredOut, 'finding')} dropped by the quality check (evidence didn't match the code)`);
  return [...notes, ...(n.extra ?? [])];
}

const MAX_LISTED = 30;

export interface SummaryInput {
  summary: string;
  findings: GatedFinding[];
  /** Vulnerable packages without a line to comment on */
  packages?: ListedPackage[];
  notes: string[];
  alreadyPosted: number;
  /** Null when only the scanners ran. */
  model: string | null;
  detailsUrl?: string;
  /** Findings that couldn't be posted inline (GitHub rejected the line), listed in the body instead. */
  inlineFallback?: GatedFinding[];
}

export function summaryBody(s: SummaryInput): string {
  const lines = ['## CodeSage review', '', s.summary.trim(), ''];
  lines.push(issuesHeadline([...s.findings, ...(s.packages ?? [])].map((f) => f.severity), s.alreadyPosted));
  lines.push('', ...s.notes.map((n) => `- ${n}`));

  if (s.packages?.length) {
    lines.push('', '### Vulnerable packages');
    for (const p of s.packages.slice(0, MAX_LISTED)) lines.push(`- **${SEVERITY[p.severity]}** ${p.title}, in \`${p.path}\`. ${p.explanation}`);
    if (s.packages.length > MAX_LISTED) lines.push(`- and ${s.packages.length - MAX_LISTED} more`);
  }

  if (s.inlineFallback?.length) {
    lines.push('', '### Issues');
    for (const f of s.inlineFallback) lines.push(`${issueLinePrefix(f.severity, f.path, f.line, f.title)} ${f.explanation}`);
  }
  lines.push('', `<sub>${s.model ? `Model: ${s.model}` : 'Security scan only'}${s.detailsUrl ? ` · [Open in CodeSage](${s.detailsUrl})` : ''}</sub>`);
  return lines.join('\n');
}
