import type { PrFinding } from '@codesage/ai';
import { spotLines, type EvalCase, type Expected, type Spot } from './cases';

export interface Comment {
  path: string;
  line: number;
  endLine: number;
  severity: PrFinding['severity'];
  category: PrFinding['category'];
  title: string;
  text: string;
}

export interface ExpectedResult {
  id: string;
  what: string;
  kind: Expected['kind'];
  /** posted: in the review. filtered: the AI found it, our quality gate dropped it. missed: never found. */
  status: 'posted' | 'filtered' | 'missed';
  severity: PrFinding['severity'] | null;
  rated: 'ok' | 'too_high' | 'too_low' | null;
}

export interface CaseScore {
  id: string;
  type: EvalCase['type'];
  expected: ExpectedResult[];
  /** Posted, but not something we planted or accepted: a false alarm until someone judges it. */
  unexpected: Comment[];
}

const RANK = { low: 0, medium: 1, high: 2, critical: 3 } as const;
/** Models are often a line or two off. */
const NEARBY = 2;

export const toComment = (f: Omit<PrFinding, 'evidence' | 'suggestion'>): Comment => ({
  path: f.path,
  line: f.line,
  endLine: Math.max(f.line, f.endLine ?? f.line),
  severity: f.severity,
  category: f.category,
  title: f.title,
  text: `${f.title}. ${f.explanation}`,
});

/** Right file, right place and about the right thing. */
export function matches(c: Comment, s: Spot, lines: number[]): boolean {
  return c.path === s.file && lines.some((l) => l >= c.line - NEARBY && l <= c.endLine + NEARBY) && new RegExp(s.about, 'i').test(c.text);
}

function rate(severity: Comment['severity'], agreed: Comment['severity'][]): 'ok' | 'too_high' | 'too_low' {
  if (agreed.includes(severity)) return 'ok';
  return RANK[severity] > Math.max(...agreed.map((s) => RANK[s])) ? 'too_high' : 'too_low';
}

export function scoreCase(c: EvalCase, found: Comment[], posted: Comment[]): CaseScore {
  const isAt = (s: Spot) => {
    const lines = spotLines(c, s);
    return (x: Comment) => matches(x, s, lines);
  };
  const expected = c.expected.map((e): ExpectedResult => {
    const hit = posted.find(isAt(e));
    const seen = hit ?? found.find(isAt(e));
    return {
      id: e.id,
      what: e.what,
      kind: e.kind,
      status: hit ? 'posted' : seen ? 'filtered' : 'missed',
      severity: seen?.severity ?? null,
      rated: seen ? rate(seen.severity, e.severity) : null,
    };
  });
  const known = [...c.expected, ...c.acceptable].map(isAt);
  return { id: c.id, type: c.type, expected, unexpected: posted.filter((p) => !known.some((is) => is(p))) };
}

export interface Totals {
  bugs: number;
  caught: number;
  /** Found by the AI, dropped by our filter. */
  filtered: number;
  unexpected: number;
  /** Clean pull requests that got at least one comment. */
  noisyClean: number;
  clean: number;
  tooHigh: number;
  tooLow: number;
  rated: number;
  oldMinor: number;
  oldMinorPosted: number;
  gaps: number;
  gapsCaught: number;
}

export function totals(scores: CaseScore[]): Totals {
  const all = scores.flatMap((s) => s.expected);
  const of = (kind: Expected['kind']) => all.filter((e) => e.kind === kind);
  const posted = (es: ExpectedResult[]) => es.filter((e) => e.status === 'posted').length;
  const clean = scores.filter((s) => s.type === 'clean');
  return {
    bugs: of('bug').length,
    caught: posted(of('bug')),
    filtered: of('bug').filter((e) => e.status === 'filtered').length,
    unexpected: scores.reduce((n, s) => n + s.unexpected.length, 0),
    noisyClean: clean.filter((s) => s.unexpected.length > 0).length,
    clean: clean.length,
    tooHigh: all.filter((e) => e.rated === 'too_high').length,
    tooLow: all.filter((e) => e.rated === 'too_low').length,
    rated: all.filter((e) => e.rated).length,
    oldMinor: of('old_minor').length,
    oldMinorPosted: posted(of('old_minor')),
    gaps: of('gap').length,
    gapsCaught: posted(of('gap')),
  };
}
