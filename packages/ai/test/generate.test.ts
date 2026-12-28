import { describe, expect, it } from 'vitest';
import { APICallError } from 'ai';
import { MockLanguageModelV1 } from 'ai/test';
import { z } from 'zod';
import { generateWithFallback } from '../src/generate';
import { costUsd } from '../src/pricing';
import { checkReview } from '../src/quality';
import { resolveEscalation, resolveSecondReviewer } from '../src/providers';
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

describe('quality switch', () => {
  // Poor below 10; the number itself is the score.
  const check = (o: { n: number }) => ({ problem: o.n < 10 ? 'too low' : null, score: o.n });
  const go = async (first: ResolvedModel, escalation: ResolvedModel | null) => {
    const calls: AiCall[] = [];
    const result = await generateWithFallback([first, fake({ text: '{"n":99}' })], req, { check, escalation, onCall: (c) => void calls.push(c) });
    return { n: result.object.n, poor: result.poor, outcomes: calls.map((c) => c.outcome) };
  };
  const strong = (r: Reply | Error) => fake(r, { provider: 'anthropic', modelId: 'strong' });

  it('leaves a good answer alone', async () => {
    expect(await go(fake({ text: '{"n":50}' }), strong({ text: '{"n":60}' }))).toEqual({ n: 50, poor: false, outcomes: ['ok'] });
  });
  it('asks the stronger model once, and keeps the better answer', async () => {
    expect(await go(fake({ text: '{"n":2}' }), strong({ text: '{"n":50}' }))).toEqual({ n: 50, poor: false, outcomes: ['poor', 'ok'] });
    expect(await go(fake({ text: '{"n":2}' }), strong({ text: '{"n":3}' }))).toEqual({ n: 3, poor: true, outcomes: ['poor', 'poor'] });
    expect(await go(fake({ text: '{"n":2}' }), strong({ text: '{"n":1}' }))).toEqual({ n: 2, poor: true, outcomes: ['poor', 'poor'] });
  });
  it('keeps the first answer when the stronger model fails, is off, or is the same model', async () => {
    expect(await go(fake({ text: '{"n":2}' }), strong(new Error('down')))).toEqual({ n: 2, poor: true, outcomes: ['poor', 'error'] });
    expect(await go(fake({ text: '{"n":2}' }), null)).toEqual({ n: 2, poor: true, outcomes: ['poor'] });
    expect(await go(fake({ text: '{"n":2}' }), fake({ text: '{"n":50}' }))).toEqual({ n: 2, poor: true, outcomes: ['poor'] });
  });
  it('reads AI_ESCALATION_MODEL, ignoring free models and providers without a key', () => {
    const env = { ANTHROPIC_API_KEY: 'a', OPENROUTER_API_KEY: 'o' };
    expect(resolveEscalation({ ...env, AI_ESCALATION_MODEL: 'anthropic:claude-sonnet-5-5' })).toMatchObject({ provider: 'anthropic', modelId: 'claude-sonnet-5-5' });
    for (const v of ['', 'claude', 'openai:gpt', 'openrouter:openrouter/free', 'openrouter:vendor/x:free']) {
      expect(resolveEscalation({ ...env, AI_ESCALATION_MODEL: v })).toBeNull();
    }
  });
  it('reads AI_SECOND_REVIEWER: Groq by default, free models allowed, "none" switches it off', () => {
    expect(resolveSecondReviewer({ GROQ_API_KEY: 'g' })).toMatchObject({ provider: 'groq', modelId: 'openai/gpt-oss-120b', free: true });
    expect(resolveSecondReviewer({ GROQ_API_KEY: 'g', OPENAI_API_KEY: 'o', AI_SECOND_REVIEWER: 'openai:gpt-4.1-mini' })).toMatchObject({ provider: 'openai' });
    expect(resolveSecondReviewer({ GROQ_API_KEY: 'g', AI_SECOND_REVIEWER: 'none' })).toBeNull();
    expect(resolveSecondReviewer({})).toBeNull();
  });
});

describe('checkReview', () => {
  const review = (over: object = {}) => ({ improvedCode: 'const a = 1;', explanation: '', detectedIssues: [], suggestions: [], ...over });
  const issue = (line: number | null) => ({ type: 'bug' as const, severity: 'low' as const, line, description: '', recommendation: '' });
  const code = 'a\nb\nc';
  it('accepts clean code with no issues, and issues on real lines', () => {
    expect(checkReview(review(), code).problem).toBeNull();
    expect(checkReview(review({ detectedIssues: [issue(1), issue(3), issue(null)] }), code).problem).toBeNull();
  });
  it('catches missing code, placeholders and lines that do not exist', () => {
    expect(checkReview(review({ improvedCode: ' ' }), code).problem).toMatch(/empty/);
    for (const p of ['// ... rest of the code', '# rest of code here', '/* existing code */', '// ... existing code ...', '<!-- remaining code unchanged -->']) {
      expect(checkReview(review({ improvedCode: `a();\n${p}\n` }), code).problem, p).toMatch(/placeholders/);
    }
    expect(checkReview(review({ detectedIssues: [issue(4)] }), code).problem).toMatch(/lines/);
  });
  it('does not mistake ordinary comments for placeholders', () => {
    for (const p of ['// Handle the rest of the items', '# other users can read this', '// existing code paths call this twice', '...rest,']) {
      expect(checkReview(review({ improvedCode: p }), code).problem, p).toBeNull();
    }
    expect(checkReview(review({ improvedCode: '// existing code' }), 'x\n// existing code').problem).toBeNull();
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
