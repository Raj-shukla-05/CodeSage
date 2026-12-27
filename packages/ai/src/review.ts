import { buildUserPrompt, SYSTEM_PROMPT } from './prompt';
import { resolveModels, type ProviderId, type ResolvedModel } from './providers';
import { reviewSchema, type ReviewOutput } from './schema';
import { LruCache, reviewCacheKey } from './cache';
import { preferencesFingerprint, type ReviewPreferences } from './preferences';
import { generateWithFallback, NO_PROVIDER_MESSAGE, ReviewError, type GenerateOptions } from './generate';

export interface ReviewResult {
  review: ReviewOutput;
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
  cached: boolean;
}

const cache = new LruCache<Omit<ReviewResult, 'cached'>>(100);

/**
 * Reviews code with the preferred provider, falling back to the next configured
 * provider if a call fails (e.g. 503 overload). Identical submissions are cached.
 */
export async function reviewCode(
  code: string,
  language: string,
  opts: { models?: ResolvedModel[]; useCache?: boolean; preferences?: ReviewPreferences | null } & GenerateOptions = {},
): Promise<ReviewResult> {
  const useCache = opts.useCache ?? true;
  const key = reviewCacheKey(code, language, preferencesFingerprint(opts.preferences));
  const hit = useCache ? cache.get(key) : undefined;
  if (hit) return { ...hit, durationMs: 0, cached: true };

  const models = opts.models ?? resolveModels(process.env, 'review');
  if (models.length === 0) throw new ReviewError(NO_PROVIDER_MESSAGE);

  const { object, ...meta } = await generateWithFallback(models, {
    schema: reviewSchema,
    system: SYSTEM_PROMPT,
    prompt: buildUserPrompt(code, language, opts.preferences),
  }, { onCall: opts.onCall });
  const result = { review: object, ...meta };
  if (useCache) cache.set(key, result);
  return { ...result, cached: false };
}
