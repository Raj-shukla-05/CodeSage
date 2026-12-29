import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveModels, resolveSecondReviewer, type ResolvedModel } from '@codesage/ai';
import pino from 'pino';
import { createSecondReviewer } from '../src/pr/secondReviewer';
import { readBaseline, regressions, type Setup } from './baseline';
import { loadCases } from './cases';
import { meterModel } from './model';
import { report, type EvalResult } from './report';
import { runCase } from './runCase';

/** Repeats the reviews of the test pull requests from stored answers: no AI requests, no keys. Fails when they got worse. */

// CodeSage's default models, whatever this machine has set. The keys are never used: the cap below is 0 requests.
const env = { GEMINI_API_KEY: 'unused', GROQ_API_KEY: 'unused', GROQ_PLAN: 'paid', AI_ORDER_PR: 'gemini' } as unknown as NodeJS.ProcessEnv;
const COMMANDS: Record<Setup, string> = { main: 'pnpm eval --save-baseline', 'second-reviewer': 'pnpm eval --second groq:openai/gpt-oss-120b --save-baseline', lookup: 'pnpm eval --set lookup --save-baseline' };
const casesOf = (setup: Setup) => loadCases(join(dirname(fileURLToPath(import.meta.url)), setup === 'lookup' ? 'lookup' : 'cases'));

async function check(setup: Setup): Promise<boolean> {
  const baseline = readBaseline(setup);
  if (!baseline) throw new Error(`no baseline for ${setup}`);
  const cases = casesOf(setup);
  let missing = false;
  const replay = (resolved: ResolvedModel) =>
    meterModel(resolved, {
      read: (key) => {
        const saved = baseline.answers[key] ?? null;
        missing ||= !saved;
        return saved;
      },
      write: () => undefined,
      now: Date.now,
      sleep: async () => undefined,
      gapMs: 0,
      maxRequests: 0,
    }).model;
  const main = replay(resolveModels(env, 'pr')[0]!);
  const second = setup !== 'second-reviewer' ? null : createSecondReviewer(main, replay(resolveSecondReviewer(env)!));
  const result: EvalResult = { date: baseline.date, model: baseline.model, cases: [], notMeasured: [] };
  const stale: string[] = [];
  for (const c of cases) {
    missing = false;
    try {
      const run = await runCase(c, main, pino({ level: 'silent' }), { second });
      result.cases.push({ ...run.score, costUsd: run.costUsd, durationMs: 0 });
    } catch (err) {
      if (!missing) throw err;
      stale.push(c.id);
    }
  }

  console.log(`\n${setup}: ${baseline.model}`);
  if (stale.length) {
    console.log(`  FAIL no stored answer for ${stale.length} of ${cases.length} test pull requests (${stale.slice(0, 3).join(', ')}${stale.length > 3 ? ', ...' : ''}).`);
    console.log(`  What the AI is sent, the model or a test pull request changed. Measure again: ${COMMANDS[setup]}`);
    return false;
  }
  const worse = regressions(result, baseline);
  const text = report(result, baseline).split('\n');
  for (const line of text.slice(text.findIndex((l) => l.startsWith('Bugs caught')))) if (line && !line.startsWith('Cost')) console.log(`  ${line}`);
  for (const w of worse) console.log(`  FAIL ${w}`);
  if (worse.length) console.log(`  If this is acceptable, save it as the new score to beat: ${COMMANDS[setup]}`);
  return worse.length === 0;
}

const ok = [await check('main'), await check('second-reviewer'), await check('lookup')].every(Boolean);
console.log(ok ? '\nReviews are as good as before.' : '\nReviews need attention, see FAIL above.');
if (!ok) process.exitCode = 1;
