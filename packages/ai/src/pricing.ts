import type { ProviderId } from './providers';

/**
 * USD per 1M tokens (paid tier, text). Output includes "thinking" tokens.
 * Update by hand when a provider changes prices; saved calls keep the cost of their day.
 * A model missing here has an unknown cost, never a zero one.
 * Checked 2026-12-27: https://aistudio.google.com/docs/pricing
 */
const PRICES: Record<string, { input: number; output: number }> = {
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  // Price from 2027-01-01 (half of this until then); only used to compare models so far.
  'gemini-3.8-flash': { input: 1.5, output: 7.5 },
  // Groq, paid plan only (https://console.groq.com/docs/models)
  'openai/gpt-oss-120b': { input: 0.33, output: 0.71 },
  'qwen/qwen3.8-27b': { input: 0.8, output: 4 },
};

export interface BilledTokens {
  inputTokens: number;
  /** Everything billed as output, thinking included. */
  outputTokens: number;
}

/** Cost of one answered call in USD, or null when we don't know the price. */
export function costUsd(call: { provider: ProviderId; model: string; free: boolean; reportedCostUsd?: number | null }, tokens: BilledTokens | null): number | null {
  if (call.provider === 'ollama' || call.free) return 0;
  // OpenRouter tells us what it charged.
  if (typeof call.reportedCostUsd === 'number') return call.reportedCostUsd;
  // "-001" style suffixes are versions of the same model.
  const price = PRICES[call.model] ?? PRICES[call.model.replace(/-\d{3}$/, '')];
  if (!price || !tokens) return null;
  return (tokens.inputTokens * price.input + tokens.outputTokens * price.output) / 1_000_000;
}
