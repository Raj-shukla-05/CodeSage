import type { AiCall, PrFinding, ResolvedModel, reviewPullRequest } from '@codesage/ai';
import type { Logger } from '@codesage/logger';
import type { EvalCase } from './cases';
import { applyVerdicts, checkReports, onlyIn, type Judged } from './checker';
import { runCase, type CaseRun } from './runCase';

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
  const reports = onlyIn(b.posted, a.posted);
  const calls: AiCall[] = [];
  const verdicts = reports.length ? await check(first, a.input!, a.posted, reports, (call) => calls.push(call)) : [];
  const { approved, judged } = applyVerdicts(reports, verdicts, b.found);

  const findings: PrFinding[] = [...a.found, ...approved];
  const merged: typeof reviewPullRequest = async () => ({
    object: { summary: '', findings }, provider: first.provider, model: first.modelId, inputTokens: 0, outputTokens: 0, durationMs: 0,
  });
  const final = await run(c, first, log, merged);
  const costs = [a.costUsd, b.costUsd, ...calls.map((x) => x.costUsd)];
  return { ...final, judged, costUsd: costs.includes(null) ? null : costs.reduce<number>((n, x) => n + x!, 0) };
}
