import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolveModels, ReviewError, type ResolvedModel } from '@codesage/ai';
import pino from 'pino';
import { readBaseline, writeBaseline, type Setup } from './baseline';
import { loadCases } from './cases';
import { meterModel, RequestCapError, type LastAnswer, type SavedAnswer } from './model';
import { report, type CaseResult, type EvalResult } from './report';
import { runCase } from './runCase';
import { createSecondReviewer } from '../src/pr/secondReviewer';

// Gemini's free plan allows 15 requests a minute and 500 a day. The gap covers retries too, so this is 12 a minute at most.
const GAP_MS = 5_000;
// Other models (--model): some Gemini ones allow 5 requests a minute, Groq's free plan 8K tokens a minute (a review takes 2-3K).
const OTHER_MODEL_GAP_MS = { gemini: 13_000, groq: 20_000 };
const MAX_REQUESTS = 40;
const WAITS_MS = [60_000, 120_000];

// --set lookup runs the test pull requests whose proof sits in files that imports don't lead to.
// --tune leaves the holdout pull requests out: don't adjust the prompt to them, or they stop telling us anything.
const { values: args } = parseArgs({
  // `pnpm eval -- --only x` passes the "--" on.
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { only: { type: 'string' }, fresh: { type: 'boolean' }, tune: { type: 'boolean' }, model: { type: 'string' }, second: { type: 'string' }, 'no-context': { type: 'boolean' }, 'save-baseline': { type: 'boolean' }, set: { type: 'string', default: 'cases' } },
});

const here = dirname(fileURLToPath(import.meta.url));
const answers = join(here, '.answers');
if (args.set !== 'cases' && args.set !== 'lookup') throw new Error('--set is "cases" or "lookup"');
if (args.set === 'lookup' && args.second && args['save-baseline']) throw new Error('the lookup baseline is for the main model only');
const setup: Setup = args.set === 'lookup' ? 'lookup' : args.second ? 'second-reviewer' : 'main';
mkdirSync(answers, { recursive: true });

/** Finds a model and the pace its plan allows. */
function pick(choice: string | undefined): { resolved: ResolvedModel; gapMs: number } {
  // --model is "groq:<model>" or a Gemini model. GROQ_PLAN only makes the report show paid prices: the test code is made up.
  const [, prefix, modelId] = /^(?:(gemini|groq):)?(.+)$/.exec(choice ?? '') ?? [];
  const provider = prefix === 'groq' ? 'groq' : 'gemini';
  const env = modelId ? { ...process.env, [`${provider.toUpperCase()}_MODEL`]: modelId, GROQ_PLAN: 'paid', AI_ORDER_PR: provider } : process.env;
  const resolved = resolveModels(env, 'pr').find((m) => m.provider === provider);
  if (!resolved) throw new Error(`${provider.toUpperCase()}_API_KEY is not set, or ${provider} is missing from AI_ORDER_PR`);
  return { resolved, gapMs: choice ? OTHER_MODEL_GAP_MS[provider] : GAP_MS };
}
const main = pick(args.model);
const other = args.second ? pick(args.second) : null;
const cases = loadCases(join(here, args.set)).filter((c) => (!args.only || args.only.split(',').some((part) => c.id.includes(part))) && !(args.tune && c.id.startsWith('holdout')));
if (!cases.length) throw new Error(`no test pull request matches "${args.only}"`);
if (args['save-baseline'] && (args['no-context'] || args.only || args.tune || args.model)) throw new Error('the baseline is every test pull request on the model CodeSage uses: leave out --only, --tune, --model and --no-context');

const file = (key: string) => join(answers, `${key}.json`);
/** Everything the models did for the current pull request. */
let done: LastAnswer[] = [];
/** Every answer behind this result, for --save-baseline. */
const used = new Map<string, SavedAnswer>();
const metered = ({ resolved, gapMs }: ReturnType<typeof pick>) => meterModel(resolved, {
  read: (key) => {
    const saved = !args.fresh && existsSync(file(key)) ? (JSON.parse(readFileSync(file(key), 'utf8')) as SavedAnswer) : null;
    if (saved) used.set(key, saved);
    return saved;
  },
  write: (key, saved) => {
    used.set(key, saved);
    writeFileSync(file(key), JSON.stringify(saved));
  },
  now: Date.now,
  sleep: async (ms) => void (await sleep(ms)),
  gapMs,
  maxRequests: MAX_REQUESTS,
  onDone: (l) => done.push(l),
});
const meter = metered(main);
const second = other && metered(other);
const secondReviewer = createSecondReviewer(meter.model, second?.model ?? null);
if (second && !secondReviewer) throw new Error('--second must be from another provider than the main model');
const requests = () => meter.requests() + (second?.requests() ?? 0);
const log = pino({ level: 'silent' });
const result: EvalResult = { date: new Date().toISOString().slice(0, 10), model: other ? `${main.resolved.modelId} + ${other.resolved.modelId}, checked by the first` : main.resolved.modelId, cases: [], notMeasured: [] };

let refusals = 0;
let stopped: string | null = null;
for (const c of cases) {
  while (!stopped) {
    try {
      done = [];
      const run = await runCase(c, meter.model, log, { second: secondReviewer, context: !args['no-context'] });
      const durationMs = done.reduce((n, d) => n + d.durationMs, 0);
      const saved = done.every((d) => d.saved);
      result.cases.push({ ...run.score, costUsd: run.costUsd, durationMs } satisfies CaseResult);
      console.log(`${c.id}: ${saved ? 'saved answer' : `${(durationMs / 1000).toFixed(1)} s`}`);
      for (const j of run.judged) console.log(`  ${j.verdict}: ${j.report.path}:${j.report.line} ${j.report.title}\n    ${j.reasoning}`);
      refusals = 0;
      break;
    } catch (err) {
      const message = err instanceof ReviewError && err.causes[0] ? err.causes[0].message : err instanceof Error ? err.message : String(err);
      const status = done.at(-1)?.status ?? null;
      if (err instanceof RequestCapError || requests() >= MAX_REQUESTS) {
        stopped = `stopped at the cap of ${MAX_REQUESTS} requests`;
      } else if (status === 429 || (status ?? 0) >= 500) {
        const wait = WAITS_MS[refusals++];
        if (wait === undefined) stopped = `the provider kept refusing (HTTP ${status}): ${message}`;
        else {
          console.log(`${c.id}: HTTP ${status}, waiting ${wait / 1000} s`);
          await sleep(wait);
        }
      } else if (status !== null && status >= 400 && status !== 413) {
        stopped = `HTTP ${status}: ${message}`;
      } else {
        // Timed out, too large for the plan, or answered in the wrong format: only this case is lost.
        result.notMeasured.push({ id: c.id, reason: message });
        console.log(`${c.id}: ${message}`);
        break;
      }
    }
  }
  if (stopped) result.notMeasured.push({ id: c.id, reason: stopped });
}

console.log(`\n${report(result, readBaseline(setup))}\n\nRequests sent: ${requests()}`);
if (stopped) console.log('Answers so far are saved: run again (without --fresh) to continue.');
if (args['save-baseline']) {
  if (result.notMeasured.length) throw new Error('baseline not saved: some pull requests were not measured');
  writeBaseline(setup, result, used);
  console.log('Saved as the new baseline, with the answers behind it. Check it: pnpm eval:check');
}
if (result.notMeasured.length) process.exitCode = 1;
