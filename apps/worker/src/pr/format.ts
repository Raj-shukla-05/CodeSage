import type { GithubReviewComment } from '@codesage/github';
import type { GatedFinding } from './gate';
import type { SkipReason } from './files';

const MARKER = /<!-- codesage:fp=([0-9a-f]{12}) -->/g;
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
};

/** Fingerprints hidden in comments CodeSage posted earlier. */
export function extractFingerprints(bodies: string[]): Set<string> {
  const out = new Set<string>();
  for (const b of bodies) for (const m of b.matchAll(MARKER)) out.add(m[1]);
  return out;
}

export function commentBody(f: GatedFinding): string {
  const parts = [`**${SEVERITY[f.severity]} · ${CATEGORY[f.category]}: ${f.title}**`, '', f.explanation];
  if (f.suggestion && f.manualFix) parts.push('', 'Suggested fix (apply by hand, it may change nearby lines too):', '', '```', f.suggestion, '```');
  else if (f.suggestion) parts.push('', '```suggestion', f.suggestion, '```');
  parts.push('', `<!-- codesage:fp=${f.fingerprint} -->`);
  return parts.join('\n');
}

export function toReviewComment(f: GatedFinding): GithubReviewComment {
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

export function severityCounts(findings: Pick<GatedFinding, 'severity'>[]): string {
  const order = ['critical', 'high', 'medium', 'low'] as const;
  return order
    .map((s) => [s, findings.filter((f) => f.severity === s).length] as const)
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${n} ${s}`)
    .join(', ');
}

export interface SummaryInput {
  summary: string;
  findings: GatedFinding[];
  reviewedFiles: number;
  skipped: { filename: string; reason: SkipReason }[];
  filteredOut: number;
  overCap: number;
  alreadyPosted: number;
  model: string;
  detailsUrl?: string;
  /** Findings that couldn't be posted inline (GitHub rejected the line), listed in the body instead. */
  inlineFallback?: GatedFinding[];
}

export function summaryBody(s: SummaryInput): string {
  const lines = ['## CodeSage review', '', s.summary.trim(), ''];
  lines.push(
    s.findings.length ? `**${plural(s.findings.length, 'issue')} found** (${severityCounts(s.findings)}).` : '**No issues found** in the changed lines.',
  );
  const notes: string[] = [`Files reviewed: ${s.reviewedFiles}`];
  if (s.skipped.length) {
    const shown = s.skipped.slice(0, 10).map((f) => `\`${f.filename}\` (${SKIP_TEXT[f.reason]})`);
    notes.push(`Skipped: ${shown.join(', ')}${s.skipped.length > 10 ? ` and ${s.skipped.length - 10} more` : ''}`);
  }
  if (s.overCap) notes.push(`${plural(s.overCap, 'lower-priority issue')} not shown (comment limit)`);
  if (s.alreadyPosted) notes.push(`${plural(s.alreadyPosted, 'issue')} already reported on an earlier commit`);
  if (s.filteredOut) notes.push(`${plural(s.filteredOut, 'finding')} dropped by the quality check (evidence didn't match the code)`);
  lines.push('', ...notes.map((n) => `- ${n}`));

  if (s.inlineFallback?.length) {
    lines.push('', '### Issues');
    for (const f of s.inlineFallback) lines.push(`- **${SEVERITY[f.severity]}** \`${f.path}:${f.line}\` ${f.title}: ${f.explanation}`);
  }
  lines.push('', `<sub>Model: ${s.model}${s.detailsUrl ? ` · [Open in CodeSage](${s.detailsUrl})` : ''}</sub>`);
  return lines.join('\n');
}
