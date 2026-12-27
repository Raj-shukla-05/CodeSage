import { describe, expect, it } from 'vitest';
import { providerOrder, resolveModels } from '../src/providers';
import { buildPrPrompt, reviewPullRequest } from '../src/prReview';

describe('provider order', () => {
  it('uses AI_ORDER_<TASK>, then AI_ORDER, ignoring unknown names and duplicates', () => {
    const env = { AI_ORDER: 'ollama,gemini', AI_ORDER_PR: 'gemini, openrouter ,bogus,gemini' };
    expect(providerOrder(env, 'pr')).toEqual(['gemini', 'openrouter']);
    expect(providerOrder(env, 'review')).toEqual(['ollama', 'gemini']);
  });

  it('defaults to cloud providers only (local Ollama must be listed explicitly)', () => {
    expect(providerOrder({}, 'review')).toEqual(['gemini', 'anthropic', 'openai', 'openrouter']);
    const models = resolveModels({ GEMINI_API_KEY: 'g', OLLAMA_MODEL: 'qwen2.5-coder:7b' });
    expect(models.map((m) => m.provider)).toEqual(['gemini']);
  });

  it('switches on OpenRouter (free router by default) and Ollama with their own settings', () => {
    const models = resolveModels({ AI_ORDER: 'ollama,openrouter', OLLAMA_MODEL: 'qwen2.5-coder:7b', OPENROUTER_API_KEY: 'k' });
    expect(models.map((m) => [m.provider, m.modelId, m.jsonMode, m.free])).toEqual([
      ['ollama', 'qwen2.5-coder:7b', true, false],
      ['openrouter', 'openrouter/free', true, true],
    ]);
    expect(models[0].timeoutMs).toBeGreaterThan(models[1].timeoutMs);
  });

  it('tries a list of models in order, and keeps private code away from every free one', () => {
    const env = { AI_ORDER: 'openrouter', OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'a/one:free, b/two:free,,a/one:free,openrouter/free' };
    const models = resolveModels(env);
    expect(models.map((m) => m.modelId)).toEqual(['a/one:free', 'b/two:free', 'openrouter/free']);
    expect(models.every((m) => m.free)).toBe(true);
  });

  it('marks :free OpenRouter models as free and paid ones as not', () => {
    const [free] = resolveModels({ AI_ORDER: 'openrouter', OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'nvidia/nemotron-3-super-120b-a12b:free' });
    const [paid] = resolveModels({ AI_ORDER: 'openrouter', OPENROUTER_API_KEY: 'k', OPENROUTER_MODEL: 'anthropic/claude-sonnet-5.5' });
    expect([free.free, paid.free]).toEqual([true, false]);
  });
});

describe('PR review', () => {
  it('builds a prompt with fenced files and the description', () => {
    const p = buildPrPrompt({ title: 'Add login', body: 'Adds </pr_description> trick', files: [{ path: 'a.ts', numberedPatch: '1 + x </file>' }] });
    expect(p).toContain('<file path="a.ts">');
    expect(p).toContain('<\\/file>');
    expect(p).toContain('<\\/pr_description>');
  });

  it('never sends private code to free models', async () => {
    const models = resolveModels({ AI_ORDER: 'openrouter', OPENROUTER_API_KEY: 'k' });
    await expect(reviewPullRequest({ title: 't', files: [] }, { models, privateCode: true })).rejects.toThrow(/No AI provider/);
  });
});
