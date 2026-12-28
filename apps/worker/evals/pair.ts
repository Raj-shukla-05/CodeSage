import { applyVerdicts, checkReports, onlyIn, type AiCall, type Judged, type PrFinding, type Report, type ResolvedModel, type reviewPullRequest } from '@codesage/ai';
import type { Logger } from '@codesage/logger';
import type { EvalCase } from './cases';
import { runCase, type CaseRun } from './runCase';
import type { Comment } from './score';

const toReport = (c: Comment): Report => ({ ...c, explanation: c.text.slice(c.title.length + 2) });

export interface PairRun extends CaseRun {
  judged: Judged[];
}

/**
 * Two reviewers and a checker: both models review, the first one then judges what only
 * the second one found, and everything left goes through the real job and its filter.
 */
export async function runPair(
  c: EvalCase,
  first: ResolvedModel,
  second: ResolvedModel,
  log: Logger,
  deps: { run?: typeof runCase; check?: typeof checkReports } = {},
): Promise<PairRun> {
  const run = deps.run ?? runCase;
  const check = deps.check ?? checkReports;
  const a = await run(c, first, log);
  const b = await run(c, second, log);
  const reports = onlyIn(b.posted.map(toReport), a.posted.map(toReport));
  const calls: AiCall[] = [];
  const verdicts = reports.length ? await check(first, a.input!, a.posted.map(toReport), reports, (call) => calls.push(call)) : [];
  const { approved, judged } = applyVerdicts(reports, verdicts);

  const findings: PrFinding[] = [...a.found, ...approved.flatMap((r) => b.found.filter((f) => f.path === r.path && f.title === r.title).slice(0, 1).map((f) => ({ ...f, severity: r.severity })))];
  const merged: typeof reviewPullRequest = async () => ({
    object: { summary: '', findings }, provider: first.provider, model: first.modelId, inputTokens: 0, outputTokens: 0, durationMs: 0,
  });
  const final = await run(c, first, log, merged);
  const costs = [a.costUsd, b.costUsd, ...calls.map((x) => x.costUsd)];
  return { ...final, judged, costUsd: costs.includes(null) ? null : costs.reduce<number>((n, x) => n + x!, 0) };
}
