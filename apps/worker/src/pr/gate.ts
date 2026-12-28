import { createHash } from 'node:crypto';
import type { PrFinding, Verdict } from '@codesage/ai';
import { HIDDEN, type ParsedPatch } from '@codesage/github';

/**
 * Quality gate: every AI finding must prove itself before it reaches GitHub.
 * - the file is part of the PR
 * - the quoted evidence matches the real code (small line-number slips are corrected)
 * - the lines are inside the diff, in one hunk, and include at least one added line
 * - not a duplicate, and not already posted on an earlier push
 * - on a repeated review: about new lines, unless it is high or critical
 * - a suggestion is kept only when it is a real, small change, and is one-click
 *   only when it can't leave old copies of nearby lines behind
 * - at most `maxComments`, worst first
 */

export interface GatedFinding extends PrFinding {
  line: number;
  endLine: number;
  fingerprint: string;
  /** The fix may also rewrite lines outside line..endLine: show it as plain code, not a commit button. */
  manualFix?: boolean;
}

export interface RejectedFinding {
  finding: PrFinding;
  reason: 'unknown_file' | 'no_evidence' | 'evidence_mismatch' | 'not_in_diff' | 'context_only' | 'duplicate' | 'already_posted' | 'old_code' | 'scanned';
}

export interface GateResult {
  kept: GatedFinding[];
  rejected: RejectedFinding[];
  /** Valid findings left out because of the comment cap. */
  overCap: number;
}

export interface GateOptions {
  maxComments?: number;
  /** Whether an earlier review already commented on this problem. */
  isReported?: (f: GatedFinding) => boolean;
  /** Whether a scanner already reports this problem. */
  isScanned?: (f: GatedFinding) => boolean;
  /** Repeated reviews: whether a line changed since the last one. Elsewhere only high and critical findings count. */
  isNew?: (path: string, line: number) => boolean;
  /** How far a finding may be moved to where its evidence really is. */
  searchWindow?: number;
}

const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;
const MAX_SPAN = 30;
const MAX_SUGGESTION_LINES = 30;

/** Whitespace-insensitive form used to compare code. */
export const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();

export function fingerprint(f: Pick<PrFinding, 'path' | 'title' | 'evidence'>): string {
  const key = `${f.path}|${normalize(f.title).toLowerCase()}|${normalize(f.evidence)}`;
  return createHash('sha1').update(key).digest('hex').slice(0, 12);
}

/** Removes a ``` fence the model may have wrapped around its suggestion. */
function cleanSuggestion(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const m = /^\s*```[\w-]*\n([\s\S]*?)\n?```\s*$/.exec(s);
  const out = (m ? m[1] : s).replace(/\s+$/, '');
  return out.trim() ? out : undefined;
}

/**
 * GitHub replaces exactly line..endLine. A longer suggestion is safe only when it
 * adds lines around the original ones; otherwise the model probably rewrote
 * neighbouring lines too, and committing it would leave the old ones in place.
 */
function mayOverlapNeighbours(patch: ParsedPatch, line: number, endLine: number, suggestion: string): boolean {
  const suggested = suggestion.split('\n').map(normalize).filter(Boolean);
  const textAt = (n: number) => normalize(patch.lines.get(n)?.text ?? '');
  const original = Array.from({ length: endLine - line + 1 }, (_, i) => textAt(line + i)).filter(Boolean);
  const extra = suggested.length - original.length;
  if (extra <= 0) return false;
  if (!original.every((l) => suggested.includes(l))) return true;
  for (let d = 1; d <= extra; d++) {
    if ([textAt(line - d), textAt(endLine + d)].some((l) => l && suggested.includes(l))) return true;
  }
  return false;
}

/** Finds where the evidence lines sit, starting at `start`. */
function matchesAt(patch: ParsedPatch, start: number, evidence: string[]): boolean {
  return evidence.every((ev, i) => {
    const l = patch.lines.get(start + i);
    return l !== undefined && normalize(l.text).includes(ev);
  });
}

function locate(patch: ParsedPatch, f: PrFinding, window: number): { line: number; endLine: number } | 'no_evidence' | 'evidence_mismatch' {
  const evidence = f.evidence.split('\n').map(normalize).filter(Boolean);
  if (evidence.length === 0) return 'no_evidence';
  const reportedEnd = Math.max(f.line, f.endLine ?? f.line);
  const span = Math.min(Math.max(reportedEnd - f.line + 1, evidence.length), MAX_SPAN);

  // The reported range, joined, contains the evidence (also covers a partial quote).
  const rangeText = Array.from({ length: span }, (_, i) => patch.lines.get(f.line + i)?.text ?? '').join('\n');
  if (normalize(rangeText).includes(evidence.join(' '))) return { line: f.line, endLine: f.line + span - 1 };

  // Otherwise look nearby: models are often off by a line or two.
  for (let d = 1; d <= window; d++) {
    for (const start of [f.line - d, f.line + d]) {
      if (matchesAt(patch, start, evidence)) {
        return { line: start, endLine: start + Math.max(evidence.length, span) - 1 };
      }
    }
  }
  return 'evidence_mismatch';
}

/** The same finding without the diff's "+" in front of its quoted lines, or null when it has none. */
function withoutDiffMarks(f: PrFinding): PrFinding | null {
  const lines = f.evidence.split('\n').filter((l) => l.trim());
  if (lines.length === 0 || !lines.every((l) => /^\s*\+/.test(l))) return null;
  return { ...f, evidence: lines.map((l) => l.replace(/^\s*\+/, '')).join('\n') };
}

/** Reasons that mean the AI got the code wrong (not just "already posted" or "unchanged line"). */
const UNPROVEN: ReadonlySet<RejectedFinding['reason']> = new Set(['unknown_file', 'no_evidence', 'evidence_mismatch', 'not_in_diff']);

/**
 * Is this review good enough to use? Poor when no finding can be proven, or when
 * more than half of 3+ findings can't. Zero findings is a valid answer.
 */
export function checkFindings(findings: PrFinding[], patches: Map<string, ParsedPatch>): Verdict {
  const { rejected } = applyQualityGate(findings, patches, { maxComments: Infinity });
  const wrong = rejected.filter((r) => UNPROVEN.has(r.reason)).length;
  const total = findings.length;
  const poor = total > 0 && (wrong === total || (total >= 3 && wrong > total / 2));
  return { problem: poor ? `${wrong} of ${total} findings don't match the code` : null, score: total - wrong };
}

export function applyQualityGate(findings: PrFinding[], patches: Map<string, ParsedPatch>, opts: GateOptions = {}): GateResult {
  const maxComments = opts.maxComments ?? 10;
  const window = opts.searchWindow ?? 3;
  const rejected: RejectedFinding[] = [];
  const valid: GatedFinding[] = [];
  const seen = new Set<string>();

  for (const found of findings) {
    let f = found;
    const patch = patches.get(f.path);
    if (!patch) {
      rejected.push({ finding: f, reason: 'unknown_file' });
      continue;
    }
    let where = locate(patch, f, window);
    // Only when the quote as given isn't in the code: a line of code can start with "+" too.
    const unmarked = where === 'evidence_mismatch' ? withoutDiffMarks(f) : null;
    if (unmarked) {
      f = unmarked;
      where = locate(patch, f, window);
    }
    if (typeof where === 'string') {
      rejected.push({ finding: f, reason: where });
      continue;
    }

    const range = Array.from({ length: where.endLine - where.line + 1 }, (_, i) => patch.lines.get(where.line + i));
    if (range.some((l) => !l) || new Set(range.map((l) => l!.hunk)).size > 1) {
      rejected.push({ finding: f, reason: 'not_in_diff' });
      continue;
    }
    if (!range.some((l) => l!.added)) {
      rejected.push({ finding: f, reason: 'context_only' });
      continue;
    }

    const fp = fingerprint(f);
    if (seen.has(fp)) {
      rejected.push({ finding: f, reason: 'duplicate' });
      continue;
    }
    seen.add(fp);

    let suggestion = cleanSuggestion(f.suggestion);
    const original = range.map((l) => l!.text).join('\n');
    // The AI saw a placeholder instead of a secret: committing its fix would put that in the code.
    if (suggestion && (suggestion.includes(HIDDEN) || original.includes(HIDDEN) || normalize(suggestion) === normalize(original) || suggestion.split('\n').length > MAX_SUGGESTION_LINES)) {
      suggestion = undefined;
    }

    const manualFix = suggestion !== undefined && mayOverlapNeighbours(patch, where.line, where.endLine, suggestion);
    const gated = { ...f, line: where.line, endLine: where.endLine, suggestion, manualFix, fingerprint: fp };
    if (opts.isScanned?.(gated)) rejected.push({ finding: f, reason: 'scanned' });
    else if (opts.isReported?.(gated)) rejected.push({ finding: f, reason: 'already_posted' });
    else if (opts.isNew && SEVERITY_RANK[f.severity] > SEVERITY_RANK.high && !range.some((l) => opts.isNew!(f.path, l!.line))) rejected.push({ finding: f, reason: 'old_code' });
    else valid.push(gated);
  }

  valid.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.path.localeCompare(b.path) || a.line - b.line);
  return { kept: valid.slice(0, maxComments), rejected, overCap: Math.max(0, valid.length - maxComments) };
}
