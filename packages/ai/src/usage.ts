import type { ProviderId } from './providers';

/** The parts of an AI SDK response we read; `body` is the provider's raw JSON. */
export interface RawResponse {
  modelId?: string;
  body?: unknown;
}

/** One request to a model, successful or not. Saved so every review has a full bill. */
export interface AiCall {
  provider: ProviderId;
  model: string;
  /** poor = answered, but failed our quality check. */
  outcome: 'ok' | 'poor' | 'error';
  /** Why it failed or was poor. */
  detail?: string;
  /** Null when the provider never told us (e.g. a timeout). */
  inputTokens: number | null;
  /** Everything billed as output, thinking included. */
  outputTokens: number | null;
  /** The part of outputTokens spent on thinking. */
  reasoningTokens: number | null;
  /** Null = unknown, not free. */
  costUsd: number | null;
  durationMs: number;
}

export interface CallTokens {
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

interface RawBody {
  modelVersion?: unknown;
  usageMetadata?: { thoughtsTokenCount?: unknown };
  usage?: { cost?: unknown; completion_tokens_details?: { reasoning_tokens?: unknown } | null };
}

const rawBody = (response: RawResponse | undefined) => (response?.body ?? undefined) as RawBody | undefined;
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** Which model answered. Gemini reports it only in the raw body (`modelVersion`). */
export function servedModel(response: RawResponse | undefined, requested: string): string {
  const version = rawBody(response)?.modelVersion;
  return (typeof version === 'string' && version) || response?.modelId || requested;
}

/**
 * Tokens we are billed for, or null if the provider reported none. The SDK leaves
 * Gemini's thinking tokens out of its output count; OpenAI-style APIs include them.
 */
export function billedTokens(usage: { promptTokens?: number; completionTokens?: number } | undefined, response: RawResponse | undefined): CallTokens | null {
  const inputTokens = count(usage?.promptTokens);
  const output = count(usage?.completionTokens);
  const body = rawBody(response);
  const thoughts = count(body?.usageMetadata?.thoughtsTokenCount);
  if (inputTokens + output + thoughts === 0) return null;
  return {
    inputTokens,
    outputTokens: output + thoughts,
    reasoningTokens: thoughts || count(body?.usage?.completion_tokens_details?.reasoning_tokens),
  };
}

/** What OpenRouter says it charged, in USD. */
export function reportedCost(response: RawResponse | undefined): number | null {
  const cost = rawBody(response)?.usage?.cost;
  return typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : null;
}
