import type { LanguageModelV1 } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';

export type ProviderId = 'gemini' | 'anthropic' | 'openai';

interface ProviderConfig {
  id: ProviderId;
  apiKeyEnv: string;
  modelEnv: string;
  defaultModel: string;
  /** Env var for a second model of the same provider, tried when the main one fails (e.g. overloaded). */
  fallbackModelEnv?: string;
  defaultFallbackModel?: string;
  create: (apiKey: string, model: string) => LanguageModelV1;
}

const PROVIDERS: Record<ProviderId, ProviderConfig> = {
  gemini: {
    id: 'gemini',
    apiKeyEnv: 'GEMINI_API_KEY',
    modelEnv: 'GEMINI_MODEL',
    defaultModel: 'gemini-2.5-flash',
    fallbackModelEnv: 'GEMINI_FALLBACK_MODEL',
    defaultFallbackModel: 'gemini-2.5-flash-lite',
    create: (apiKey, model) => createGoogleGenerativeAI({ apiKey })(model),
  },
  anthropic: {
    id: 'anthropic',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    modelEnv: 'ANTHROPIC_MODEL',
    defaultModel: 'claude-sonnet-5-5',
    create: (apiKey, model) => createAnthropic({ apiKey })(model),
  },
  openai: {
    id: 'openai',
    apiKeyEnv: 'OPENAI_API_KEY',
    modelEnv: 'OPENAI_MODEL',
    defaultModel: 'gpt-4.1-mini',
    create: (apiKey, model) => createOpenAI({ apiKey })(model),
  },
};

export interface ResolvedModel {
  provider: ProviderId;
  modelId: string;
  model: LanguageModelV1;
}

const isProvider = (v: string): v is ProviderId => v in PROVIDERS;

/**
 * Providers to try, in order: AI_PROVIDER first (default gemini), then any other
 * provider that has an API key configured. Providers without a key are skipped.
 * A provider with a fallback model (Gemini: flash-lite) adds it right after its
 * main model. Set e.g. GEMINI_FALLBACK_MODEL=none to disable it.
 */
export function resolveModels(env: NodeJS.ProcessEnv = process.env): ResolvedModel[] {
  const preferred = (env.AI_PROVIDER ?? 'gemini').toLowerCase();
  const order: ProviderId[] = [
    ...(isProvider(preferred) ? [preferred] : []),
    ...(Object.keys(PROVIDERS) as ProviderId[]).filter((p) => p !== preferred),
  ];

  return order.flatMap((id) => {
    const cfg = PROVIDERS[id];
    const apiKey = env[cfg.apiKeyEnv];
    if (!apiKey) return [];
    const modelId = env[cfg.modelEnv] || cfg.defaultModel;
    const ids = [modelId];
    const fallbackId = cfg.fallbackModelEnv ? env[cfg.fallbackModelEnv] || cfg.defaultFallbackModel : undefined;
    if (fallbackId && fallbackId.toLowerCase() !== 'none' && fallbackId !== modelId) ids.push(fallbackId);
    return ids.map((m) => ({ provider: id, modelId: m, model: cfg.create(apiKey, m) }));
  });
}
