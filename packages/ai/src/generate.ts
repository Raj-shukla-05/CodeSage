import { APICallError, generateObject, NoObjectGeneratedError, RetryError, wrapLanguageModel } from 'ai';
import type { z } from 'zod';
import type { ProviderId, ResolvedModel } from './providers';
import { costUsd } from './pricing';
import { billedTokens, reportedCost, servedModel, type AiCall, type RawResponse } from './usage';

export interface GenerateResult<T> {
  object: T;
  provider: ProviderId;
  /** The model that really answered: providers may redirect retired names, and routers pick one. */
  model: string;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
}

export interface GenerateOptions {
  /** Told about every call, failed ones included. A problem in here never fails the review. */
  onCall?: (call: AiCall) => Promise<unknown> | unknown;
}

export class ReviewError extends Error {
  constructor(message: string, readonly causes: { provider: ProviderId; message: string }[] = []) {
    super(message);
    this.name = 'ReviewError';
  }
}

export const NO_PROVIDER_MESSAGE =
  'No AI provider is configured. Set GEMINI_API_KEY (or ANTHROPIC_API_KEY / OPENAI_API_KEY / OPENROUTER_API_KEY / OLLAMA_MODEL).';

type Usage = { promptTokens?: number; completionTokens?: number } | undefined;

/** The bill for a call that got an answer (even an unusable one). */
function answeredCall(m: ResolvedModel, usage: Usage, response: RawResponse | undefined, durationMs: number) {
  const tokens = billedTokens(usage, response);
  const model = servedModel(response, m.modelId);
  return {
    provider: m.provider,
    model,
    inputTokens: tokens?.inputTokens ?? null,
    outputTokens: tokens?.outputTokens ?? null,
    reasoningTokens: tokens?.reasoningTokens ?? null,
    costUsd: costUsd({ provider: m.provider, model, free: m.free, reportedCostUsd: reportedCost(response) }, tokens),
    durationMs,
  };
}

/** The bill for a failed call. */
export function failedCall(m: ResolvedModel, thrown: unknown, durationMs: number, body?: unknown): AiCall {
  const err = RetryError.isInstance(thrown) ? thrown.lastError : thrown;
  const detail = (err instanceof Error ? err.message : String(err)).slice(0, 300);
  // It answered, but not in the format we asked for: still billed.
  if (NoObjectGeneratedError.isInstance(err)) return { ...answeredCall(m, err.usage, { ...err.response, body }, durationMs), outcome: 'error', detail };
  // Refused with an HTTP error (overloaded, bad key): nothing was generated.
  // Anything else, such as a timeout, may have been billed without telling us.
  const refused = APICallError.isInstance(err) && (err.statusCode ?? 0) >= 400;
  return {
    provider: m.provider,
    model: m.modelId,
    outcome: 'error',
    detail,
    inputTokens: null,
    outputTokens: null,
    reasoningTokens: null,
    costUsd: refused ? 0 : costUsd({ provider: m.provider, model: m.modelId, free: m.free }, null),
    durationMs,
  };
}

/**
 * Asks each model in turn for an object matching `schema`; the first valid answer
 * wins. A failure (error, timeout, or output that doesn't fit the schema) moves on
 * to the next model.
 */
export async function generateWithFallback<T>(
  models: ResolvedModel[],
  req: { schema: z.ZodType<T>; system: string; prompt: string },
  opts: GenerateOptions = {},
): Promise<GenerateResult<T>> {
  if (models.length === 0) throw new ReviewError(NO_PROVIDER_MESSAGE);
  const report = async (call: AiCall) => {
    try {
      await opts.onCall?.(call);
    } catch {
      // The caller logs its own problems; bookkeeping must not fail a review.
    }
  };
  const failures: { provider: ProviderId; message: string }[] = [];
  for (const m of models) {
    const started = Date.now();
    // Kept here because the SDK's "wrong format" error drops the raw response, and with it the full bill.
    let body: unknown;
    const model = wrapLanguageModel({
      model: m.model,
      middleware: {
        wrapGenerate: async ({ doGenerate }) => {
          const result = await doGenerate();
          body = result.rawResponse?.body;
          return result;
        },
      },
    });
    try {
      const { object, usage, response } = await generateObject({
        model,
        schema: req.schema,
        system: req.system,
        prompt: req.prompt,
        ...(m.jsonMode ? { mode: 'json' as const } : {}),
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(m.timeoutMs),
      });
      const call = answeredCall(m, usage, { ...response, body }, Date.now() - started);
      await report({ ...call, outcome: 'ok' });
      return {
        object: object as T,
        provider: call.provider,
        model: call.model,
        inputTokens: call.inputTokens ?? 0,
        outputTokens: call.outputTokens ?? 0,
        durationMs: call.durationMs,
      };
    } catch (err) {
      await report(failedCall(m, err, Date.now() - started, body));
      failures.push({ provider: m.provider, message: err instanceof Error ? err.message : String(err) });
    }
  }
  throw new ReviewError('The AI review failed with every configured provider. Please try again.', failures);
}
