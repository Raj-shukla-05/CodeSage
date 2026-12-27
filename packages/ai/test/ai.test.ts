import { describe, expect, it } from 'vitest';
import { LruCache, reviewCacheKey } from '../src/cache';
import { resolveModels } from '../src/providers';
import { reviewRequestSchema } from '../src/schema';
import { sanitizeCode } from '../src/sanitize';
import { servedModel } from '../src/usage';

describe('sanitizeCode', () => {
  it('removes null bytes and control characters but keeps whitespace', () => {
    expect(sanitizeCode('a\u0000b\u0007c\n\td')).toBe('abc\n\td');
  });
  it('enforces the max length', () => {
    expect(sanitizeCode('x'.repeat(20), 5)).toBe('xxxxx');
  });
  it('returns an empty string for non-strings', () => {
    expect(sanitizeCode(undefined)).toBe('');
  });
});

describe('LruCache', () => {
  it('evicts the least recently used entry', () => {
    const c = new LruCache<number>(2);
    c.set('a', 1);
    c.set('b', 2);
    c.get('a');
    c.set('c', 3);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBe(1);
    expect(c.size).toBe(2);
  });
  it('builds the same key regardless of surrounding whitespace and case', () => {
    expect(reviewCacheKey(' x ', 'Python')).toBe(reviewCacheKey('x', 'python'));
  });
});

describe('reviewRequestSchema', () => {
  it('accepts a supported language case-insensitively', () => {
    expect(reviewRequestSchema.parse({ code: 'print(1)', language: 'Python' }).language).toBe('python');
  });
  it('rejects unsupported languages and empty code', () => {
    expect(reviewRequestSchema.safeParse({ code: 'x', language: 'cobol' }).success).toBe(false);
    expect(reviewRequestSchema.safeParse({ code: '   ', language: 'python' }).success).toBe(false);
  });
});

describe('servedModel', () => {
  it('prefers what the provider says answered over the name we asked for', () => {
    expect(servedModel({ modelId: 'gemini-2.5-flash', body: { modelVersion: 'gemini-3.5-flash-lite' } }, 'gemini-2.5-flash')).toBe('gemini-3.5-flash-lite');
    expect(servedModel({ modelId: 'vendor/some-model:free', body: {} }, 'openrouter/free')).toBe('vendor/some-model:free');
    expect(servedModel(undefined, 'x')).toBe('x');
  });
});

describe('resolveModels', () => {
  it('puts the preferred provider first and skips providers without keys', () => {
    const models = resolveModels({ AI_PROVIDER: 'openai', GEMINI_API_KEY: 'g', OPENAI_API_KEY: 'o' });
    expect(models.map((m) => m.provider)).toEqual(['openai', 'gemini']);
  });
  it('adds the Gemini fallback model right after the main one, only when set', () => {
    expect(resolveModels({ GEMINI_API_KEY: 'g', GEMINI_FALLBACK_MODEL: 'x' }).map((m) => m.modelId)).toEqual(['gemini-3.5-flash-lite', 'x']);
    expect(resolveModels({ GEMINI_API_KEY: 'g' })).toHaveLength(1);
    expect(resolveModels({ GEMINI_API_KEY: 'g', GEMINI_FALLBACK_MODEL: 'none' })).toHaveLength(1);
  });
  it('defaults to gemini with its default model', () => {
    const [m] = resolveModels({ GEMINI_API_KEY: 'g' });
    expect(m.provider).toBe('gemini');
    expect(m.modelId).toBe('gemini-3.5-flash-lite');
  });
});
