import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolveModels, ReviewError } from '@codesage/ai';
import pino from 'pino';
import { loadCases } from './cases';
import { meterModel, RequestCapError, type SavedAnswer } from './model';
import { report, type CaseResult, type EvalResult } from './report';
import { runCase } from './runCase';

// Gemini's free plan allows 15 requests a minute and 500 a day. The gap covers retries too, so this is 12 a minute at most.
const GAP_MS = 5_000;
// Other Gemini models (--model) allow as few as 5 a minute.
const OTHER_MODEL_GAP_MS = 13_000;
const MAX_REQUESTS = 40;
const WAITS_MS = [60_000, 120_000];

// --tune leaves the holdout pull requests out: don't adjust the prompt to them, or they stop telling us anything.
const { values: args } = parseArgs({
  // `pnpm eval -- --only x` passes the "--" on.
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: { only: { type: 'string' }, fresh: { type: 'boolean' }, tune: { type: 'boolean' }, model: { type: 'string' }, 'save-baseline': { type: 'boolean' } },
});

const here = dirname(fileURLToPath(import.meta.url));
const answers = join(here, '.answers');
const baselineFile = join(here, 'baseline.json');
mkdirSync(answers, { recursive: true });

const resolved = resolveModels(args.model ? { ...process.env, GEMINI_MODEL: args.model } : process.env, 'pr').find((m) => m.provider === 'gemini');
if (!resolved) throw new Error('GEMINI_API_KEY is not set, or gemini is missing from AI_ORDER_PR');
const cases = loadCases(join(here, 'cases')).filter((c) => (!args.only || c.id.includes(args.only)) && !(args.tune && c.id.startsWith('holdout-')));
if (!cases.length) throw new Error(`no test pull request matches "${args.only}"`);
if (args['save-baseline'] && (args.only || args.tune || args.model)) throw new Error('the baseline is every test pull request on the model CodeSage uses: leave out --only, --tune and --model');

const file = (key: string) => join(answers, `${key}.json`);
const meter = meterModel(resolved, {
  read: (key) => (!args.fresh && existsSync(file(key)) ? (JSON.parse(readFileSync(file(key), 'utf8')) as SavedAnswer) : null),
  write: (key, saved) => writeFileSync(file(key), JSON.stringify(saved)),
  now: Date.now,
  sleep: async (ms) => void (await sleep(ms)),
  gapMs: args.model ? OTHER_MODEL_GAP_MS : GAP_MS,
  maxRequests: MAX_REQUESTS,
});
const log = pino({ level: 'silent' });
const result: EvalResult = { date: new Date().toISOString().slice(0, 10), model: resolved.modelId, cases: [], notMeasured: [] };

let refusals = 0;
let stopped: string | null = null;
for (const c of cases) {
  while (!stopped) {
    try {
      const run = await runCase(c, meter.model, log);
      const { durationMs, saved } = meter.last();
      result.cases.push({ ...run.score, costUsd: run.costUsd, durationMs } satisfies CaseResult);
      console.log(`${c.id}: ${saved ? 'saved answer' : `${(durationMs / 1000).toFixed(1)} s`}`);
      refusals = 0;
      break;
    } catch (err) {
      const message = err instanceof ReviewError && err.causes[0] ? err.causes[0].message : err instanceof Error ? err.message : String(err);
      const { status } = meter.last();
      if (err instanceof RequestCapError || meter.requests() >= MAX_REQUESTS) {
        stopped = `stopped at the cap of ${MAX_REQUESTS} requests`;
      } else if (status === 429 || (status ?? 0) >= 500) {
        const wait = WAITS_MS[refusals++];
        if (wait === undefined) stopped = `Gemini kept refusing (HTTP ${status})`;
        else {
          console.log(`${c.id}: HTTP ${status}, waiting ${wait / 1000} s`);
          await sleep(wait);
        }
      } else if (status !== null && status >= 400) {
        stopped = `HTTP ${status}: ${message}`;
      } else {
        // Timed out or answered in the wrong format: only this case is lost.
        result.notMeasured.push({ id: c.id, reason: message });
        console.log(`${c.id}: ${message}`);
        break;
      }
    }
  }
  if (stopped) result.notMeasured.push({ id: c.id, reason: stopped });
}

const baseline = existsSync(baselineFile) ? (JSON.parse(readFileSync(baselineFile, 'utf8')) as EvalResult) : null;
console.log(`\n${report(result, baseline)}\n\nRequests sent: ${meter.requests()}`);
if (stopped) console.log('Answers so far are saved: run again (without --fresh) to continue.');
if (args['save-baseline']) {
  if (result.notMeasured.length) throw new Error('baseline not saved: some pull requests were not measured');
  writeFileSync(baselineFile, `${JSON.stringify(result, null, 2)}\n`);
  console.log('Saved as the new baseline.');
}
if (result.notMeasured.length) process.exitCode = 1;
