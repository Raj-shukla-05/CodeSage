import { describe, expect, it } from 'vitest';
import { APICallError } from 'ai';
import { MockLanguageModelV1 } from 'ai/test';
import { z } from 'zod';
import { generateWithFallback } from '../src/generate';
import { costUsd } from '../src/pricing';
import type { ResolvedModel } from '../src/providers';
import type { AiCall } from '../src/usage';

const schema = z.object({ n: z.number() });
const req = { schema, system: 's', prompt: 'p' };

type Reply = { text: string; body?: unknown; prompt?: number; completion?: number };

function fake(reply: Reply | Error, over: Partial<ResolvedModel> = {}): ResolvedModel {
  const model = new MockLanguageModelV1({
    modelId: over.modelId ?? 'gemini-3.5-flash-lite',
    defaultObjectGenerationMode: 'json',
    doGenerate: async () => {
      if (reply instanceof Error) throw reply;
      return {
        text: reply.text,
        finishReason: 'stop',
        usage: { promptTokens: reply.prompt ?? 1000, completionTokens: reply.completion ?? 100 },
        rawCall: { rawPrompt: null, rawSettings: {} },
        rawResponse: { body: reply.body },
      };
    },
  });
  return { provider: 'gemini', modelId: 'gemini-3.5-flash-lite', model, timeoutMs: 5000, jsonMode: false, free: false, ...over };
}

async function run(models: ResolvedModel[]) {
  const calls: AiCall[] = [];
  const result = await generateWithFallback(models, req, { onCall: (c) => void calls.push(c) }).catch((e: Error) => e);
  return { result, calls };
}

describe('AI call bookkeeping', () => {
  it('bills thinking tokens as output and names the model that answered', async () => {
    const { result, calls } = await run([
      fake({ text: '{"n":1}', body: { modelVersion: 'gemini-3.5-flash-lite', usageMetadata: { thoughtsTokenCount: 400 } } }, { modelId: 'gemini-2.5-flash' }),
    ]);
    expect(result).toMatchObject({ object: { n: 1 }, model: 'gemini-3.5-flash-lite', outputTokens: 500 });
    expect(calls).toMatchObject([{ outcome: 'ok', inputTokens: 1000, outputTokens: 500, reasoningTokens: 400 }]);
    // 1000 x $0.30/M + 500 x $2.50/M
    expect(calls[0].costUsd).toBeCloseTo(0.00155, 8);
  });

  it('also bills an answer in the wrong format, then moves on', async () => {
    const { result, calls } = await run([fake({ text: '{"wrong":true}', body: { usageMetadata: { thoughtsTokenCount: 100 } } }), fake({ text: '{"n":2}' })]);
    expect(result).toMatchObject({ object: { n: 2 } });
    expect(calls.map((c) => c.outcome)).toEqual(['error', 'ok']);
    expect(calls[0].costUsd).toBeCloseTo(0.0008, 8);
  });

  it('counts a refused request as free but a lost one as unknown', async () => {
    const refused = new APICallError({ message: 'no longer available', url: 'u', requestBodyValues: {}, statusCode: 404 });
    const { result, calls } = await run([fake(refused), fake(new Error('timeout'))]);
    expect(result).toBeInstanceOf(Error);
    expect(calls.map((c) => c.costUsd)).toEqual([0, null]);
  });

  it('keeps the review when bookkeeping fails', async () => {
    const r = await generateWithFallback([fake({ text: '{"n":3}' })], req, { onCall: () => Promise.reject(new Error('db down')) });
    expect(r.object).toEqual({ n: 3 });
  });
});

describe('costUsd', () => {
  const tokens = { inputTokens: 1_000_000, outputTokens: 0 };
  it('knows local and free models cost nothing, and admits unknown prices', () => {
    expect(costUsd({ provider: 'ollama', model: 'qwen', free: false }, tokens)).toBe(0);
    expect(costUsd({ provider: 'openrouter', model: 'vendor/x', free: true }, tokens)).toBe(0);
    expect(costUsd({ provider: 'openai', model: 'new-model', free: false }, tokens)).toBeNull();
  });
  it('uses the amount OpenRouter reports', () => {
    expect(costUsd({ provider: 'openrouter', model: 'vendor/x', free: false, reportedCostUsd: 0.02 }, tokens)).toBe(0.02);
  });
  it('prices numbered versions like their base model', () => {
    expect(costUsd({ provider: 'gemini', model: 'gemini-3.5-flash-lite-001', free: false }, tokens)).toBeCloseTo(0.3);
  });
});
