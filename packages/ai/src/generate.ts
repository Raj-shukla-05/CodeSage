import { generateObject } from 'ai';
import type { z } from 'zod';
import type { ProviderId, ResolvedModel } from './providers';
import { servedModel } from './usage';

export interface GenerateResult<T> {
  object: T;
  provider: ProviderId;
  /** The model that really answered: providers may redirect retired names, and routers pick one. */
  model: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

export class ReviewError extends Error {
  constructor(message: string, readonly causes: { provider: ProviderId; message: string }[] = []) {
    super(message);
    this.name = 'ReviewError';
  }
}

export const NO_PROVIDER_MESSAGE =
  'No AI provider is configured. Set GEMINI_API_KEY (or ANTHROPIC_API_KEY / OPENAI_API_KEY / OPENROUTER_API_KEY / OLLAMA_MODEL).';

/**
 * Asks each model in turn for an object matching `schema`; the first valid answer
 * wins. A failure (error, timeout, or output that doesn't fit the schema) moves on
 * to the next model.
 */
export async function generateWithFallback<T>(
  models: ResolvedModel[],
  req: { schema: z.ZodType<T>; system: string; prompt: string },
): Promise<GenerateResult<T>> {
  if (models.length === 0) throw new ReviewError(NO_PROVIDER_MESSAGE);
  const failures: { provider: ProviderId; message: string }[] = [];
  for (const m of models) {
    const started = Date.now();
    try {
      const { object, usage, response } = await generateObject({
        model: m.model,
        schema: req.schema,
        system: req.system,
        prompt: req.prompt,
        ...(m.jsonMode ? { mode: 'json' as const } : {}),
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(m.timeoutMs),
      });
      return {
        object: object as T,
        provider: m.provider,
        model: servedModel(response, m.modelId),
        inputTokens: usage?.promptTokens ?? 0,
        outputTokens: usage?.completionTokens ?? 0,
        durationMs: Date.now() - started,
      };
    } catch (err) {
      failures.push({ provider: m.provider, message: err instanceof Error ? err.message : String(err) });
    }
  }
  throw new ReviewError('The AI review failed with every configured provider. Please try again.', failures);
}
