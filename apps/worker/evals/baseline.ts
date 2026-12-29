import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SavedAnswer } from './model';
import type { EvalResult } from './report';
import { totals } from './score';

/** The scores to beat, with the AI answers behind them, so `pnpm eval:check` can repeat them without asking an AI. */
export interface Baseline extends EvalResult {
  answers: Record<string, SavedAnswer>;
}
/** lookup: the test pull requests in lookup/, main model only. */
export type Setup = 'main' | 'second-reviewer' | 'lookup';

const file = (setup: Setup) => join(dirname(fileURLToPath(import.meta.url)), 'baseline', `${setup}.json`);

export const readBaseline = (setup: Setup): Baseline | null => (existsSync(file(setup)) ? (JSON.parse(readFileSync(file(setup), 'utf8')) as Baseline) : null);

export function writeBaseline(setup: Setup, result: EvalResult, used: Map<string, SavedAnswer>) {
  const answers = Object.fromEntries([...used].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, saved]) => [key, trimAnswer(saved)]));
  mkdirSync(dirname(file(setup)), { recursive: true });
  writeFileSync(file(setup), `${JSON.stringify({ ...result, answers }, null, 2)}\n`);
}

/**
 * Only what a replay needs. Providers also send cookies, request ids and limits of our
 * account, which don't belong in git, so fields are picked one by one, never copied whole.
 */
export function trimAnswer({ answer, durationMs }: SavedAnswer): SavedAnswer {
  type Body = { modelVersion?: string; usageMetadata?: { thoughtsTokenCount?: number }; usage?: { cost?: number; completion_tokens_details?: { reasoning_tokens?: number } } };
  const body = (answer.rawResponse?.body ?? {}) as Body;
  return {
    durationMs,
    answer: {
      text: answer.text,
      finishReason: answer.finishReason,
      usage: { promptTokens: answer.usage.promptTokens, completionTokens: answer.usage.completionTokens },
      rawCall: { rawPrompt: null, rawSettings: {} },
      response: { modelId: answer.response?.modelId },
      rawResponse: {
        body: {
          modelVersion: body.modelVersion,
          usageMetadata: body.usageMetadata && { thoughtsTokenCount: body.usageMetadata.thoughtsTokenCount },
          usage: body.usage && { cost: body.usage.cost, completion_tokens_details: { reasoning_tokens: body.usage.completion_tokens_details?.reasoning_tokens } },
        },
      },
    },
  };
}

/** What got worse, in plain words. Test pull requests that no longer exist don't count. */
export function regressions(now: EvalResult, before: EvalResult): string[] {
  const ids = new Set(now.cases.map((c) => c.id));
  const [a, b] = [totals(before.cases.filter((c) => ids.has(c.id))), totals(now.cases)];
  return [
    b.caught < a.caught && `bugs caught: ${a.caught} -> ${b.caught}`,
    b.unexpected > a.unexpected && `unexpected comments: ${a.unexpected} -> ${b.unexpected}`,
    b.oldMinorPosted > a.oldMinorPosted && `old minor problems posted: ${a.oldMinorPosted} -> ${b.oldMinorPosted}`,
  ].filter((s) => s !== false);
}
