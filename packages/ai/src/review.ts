import { generateObject } from 'ai';
import { buildUserPrompt, SYSTEM_PROMPT } from './prompt';
import { resolveModels, type ProviderId, type ResolvedModel } from './providers';
import { reviewSchema, type ReviewOutput } from './schema';
import { LruCache, reviewCacheKey } from './cache';
import { preferencesFingerprint, type ReviewPreferences } from './preferences';

export interface ReviewResult {
  review: ReviewOutput;
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  cached: boolean;
}

export class ReviewError extends Error {
  constructor(message: string, readonly causes: { provider: ProviderId; message: string }[] = []) {
    super(message);
    this.name = 'ReviewError';
  }
}

const cache = new LruCache<Omit<ReviewResult, 'cached'>>(100);
const TIMEOUT_MS = 60_000;

/**
 * Reviews code with the preferred provider, falling back to the next configured
 * provider if a call fails (e.g. 503 overload). Identical submissions are cached.
 */
export async function reviewCode(
  code: string,
  language: string,
  opts: { models?: ResolvedModel[]; useCache?: boolean; preferences?: ReviewPreferences | null } = {},
): Promise<ReviewResult> {
  const useCache = opts.useCache ?? true;
  const key = reviewCacheKey(code, language, preferencesFingerprint(opts.preferences));
  const hit = useCache ? cache.get(key) : undefined;
  if (hit) return { ...hit, durationMs: 0, cached: true };

  const models = opts.models ?? resolveModels();
  if (models.length === 0) {
    throw new ReviewError('No AI provider is configured. Set GEMINI_API_KEY (or ANTHROPIC_API_KEY / OPENAI_API_KEY).');
  }

  const failures: { provider: ProviderId; message: string }[] = [];
  for (const m of models) {
    const started = Date.now();
    try {
      const { object, usage } = await generateObject({
        model: m.model,
        schema: reviewSchema,
        system: SYSTEM_PROMPT,
        prompt: buildUserPrompt(code, language, opts.preferences),
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const result = {
        review: object,
        provider: m.provider,
        model: m.modelId,
        inputTokens: usage?.promptTokens ?? 0,
        outputTokens: usage?.completionTokens ?? 0,
        durationMs: Date.now() - started,
      };
      if (useCache) cache.set(key, result);
      return { ...result, cached: false };
    } catch (err) {
      failures.push({ provider: m.provider, message: err instanceof Error ? err.message : String(err) });
    }
  }

  throw new ReviewError('The AI review failed with every configured provider. Please try again.', failures);
}
