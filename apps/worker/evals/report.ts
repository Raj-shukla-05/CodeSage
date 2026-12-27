import { totals, type CaseScore } from './score';

export interface CaseResult extends CaseScore {
  costUsd: number | null;
  durationMs: number;
}

export interface EvalResult {
  date: string;
  model: string;
  cases: CaseResult[];
  /** Cases without an answer. They are left out of every score. */
  notMeasured: { id: string; reason: string }[];
}

const pct = (n: number, of: number) => (of ? ` (${Math.round((n / of) * 100)}%)` : '');
const statuses = (r: EvalResult) => new Map(r.cases.flatMap((c) => c.expected.map((e) => [`${c.id}/${e.id}`, e.status] as const)));

export function report(r: EvalResult, baseline?: EvalResult | null): string {
  const t = totals(r.cases);
  const out = [`CodeSage evals: ${r.model}, ${r.cases.length} of ${r.cases.length + r.notMeasured.length} pull requests measured`, ''];
  for (const c of r.cases) {
    out.push(c.id);
    for (const e of c.expected) {
      const good = e.kind === 'old_minor' ? e.status !== 'posted' : e.status === 'posted';
      const label = e.kind === 'old_minor' ? 'old, minor: ' : e.kind === 'gap' ? 'known gap: ' : '';
      const rated = e.severity ? `, rated ${e.severity}${e.rated === 'ok' ? '' : ` (${e.rated!.replace('_', ' ')})`}` : '';
      out.push(`  ${good ? 'ok  ' : 'FAIL'} ${label}${e.what}: ${e.status}${rated}`);
    }
    for (const u of c.unexpected) out.push(`  ?    unexpected ${u.severity} at ${u.path}:${u.line}: ${u.text}`);
    if (!c.expected.length && !c.unexpected.length) out.push('  ok   no comments');
  }
  for (const n of r.notMeasured) out.push(`${n.id}\n  --   not measured: ${n.reason}`);

  const costs = r.cases.map((c) => c.costUsd);
  const cost = costs.includes(null) ? 'unknown' : `$${costs.reduce<number>((a, b) => a + b!, 0).toFixed(4)}`;
  const avg = r.cases.length ? r.cases.reduce((n, c) => n + c.durationMs, 0) / r.cases.length / 1000 : 0;
  out.push(
    '',
    `Bugs caught:           ${t.caught} of ${t.bugs}${pct(t.caught, t.bugs)}; ${t.filtered} more found by the AI but dropped by our filter`,
    `Unexpected comments:   ${t.unexpected}; ${t.noisyClean} of ${t.clean} clean pull requests got one`,
    `Severity:              ${t.tooHigh} too high, ${t.tooLow} too low, of ${t.rated} rated`,
    `Old minor problems:    ${t.oldMinorPosted} of ${t.oldMinor} posted (should be 0)`,
    `Known gaps:            ${t.gapsCaught} of ${t.gaps} caught`,
    `Cost at paid prices:   ${cost}; ${avg.toFixed(1)} s per review`,
  );

  if (baseline) {
    const before = statuses(baseline);
    const changed = [...statuses(r)].filter(([id, s]) => before.has(id) && before.get(id) !== s);
    out.push('', `Compared with the baseline (${baseline.model}, ${baseline.date}): ${changed.length ? '' : 'no expected result changed'}`);
    for (const [id, s] of changed) out.push(`  ${id}: ${before.get(id)} -> ${s}`);
  }
  return out.join('\n');
}
