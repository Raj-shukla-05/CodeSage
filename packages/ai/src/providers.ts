import type { LanguageModelV1 } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';

export type ProviderId = 'gemini' | 'anthropic' | 'openai' | 'openrouter' | 'ollama';
/** What the model is used for. Each task can have its own provider order (AI_ORDER_<TASK>). */
export type AiTask = 'review' | 'pr';

interface ProviderConfig {
  id: ProviderId;
  /** Env var that switches the provider on (an API key, or a model name for local Ollama). */
  enableEnv: string;
  modelEnv: string;
  defaultModel: string;
  /** Env var for a second model of the same provider, tried when the main one fails (e.g. overloaded). */
  fallbackModelEnv?: string;
  /** Local and free models are slow or rate limited: give them longer. */
  timeoutMs: number;
  /** OpenAI-compatible endpoints don't all support JSON schema output: ask for plain JSON instead. */
  jsonMode: boolean;
  create: (env: NodeJS.ProcessEnv, model: string) => LanguageModelV1;
}

const PROVIDERS: Record<ProviderId, ProviderConfig> = {
  gemini: {
    id: 'gemini',
    enableEnv: 'GEMINI_API_KEY',
    modelEnv: 'GEMINI_MODEL',
    defaultModel: 'gemini-3.5-flash-lite',
    fallbackModelEnv: 'GEMINI_FALLBACK_MODEL',
    timeoutMs: 90_000,
    jsonMode: false,
    create: (env, model) => createGoogleGenerativeAI({ apiKey: env.GEMINI_API_KEY })(model),
  },
  anthropic: {
    id: 'anthropic',
    enableEnv: 'ANTHROPIC_API_KEY',
    modelEnv: 'ANTHROPIC_MODEL',
    defaultModel: 'claude-sonnet-5-5',
    timeoutMs: 90_000,
    jsonMode: false,
    create: (env, model) => createAnthropic({ apiKey: env.ANTHROPIC_API_KEY })(model),
  },
  openai: {
    id: 'openai',
    enableEnv: 'OPENAI_API_KEY',
    modelEnv: 'OPENAI_MODEL',
    defaultModel: 'gpt-4.1-mini',
    timeoutMs: 90_000,
    jsonMode: false,
    create: (env, model) => createOpenAI({ apiKey: env.OPENAI_API_KEY })(model),
  },
  openrouter: {
    id: 'openrouter',
    enableEnv: 'OPENROUTER_API_KEY',
    modelEnv: 'OPENROUTER_MODEL',
    // OpenRouter's free router: a random free model that supports the request, not the best one.
    defaultModel: 'openrouter/free',
    timeoutMs: 120_000,
    jsonMode: true,
    create: (env, model) =>
      createOpenAI({ apiKey: env.OPENROUTER_API_KEY, baseURL: 'https://openrouter.ai/api/v1', compatibility: 'compatible', name: 'openrouter' })(model),
  },
  ollama: {
    id: 'ollama',
    enableEnv: 'OLLAMA_MODEL',
    modelEnv: 'OLLAMA_MODEL',
    defaultModel: 'qwen2.5-coder:7b',
    // CPU-only laptops run a 7B model at a few tokens per second.
    timeoutMs: 600_000,
    jsonMode: true,
    create: (env, model) =>
      createOpenAI({ apiKey: 'ollama', baseURL: `${(env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/$/, '')}/v1`, compatibility: 'compatible', name: 'ollama' })(model),
  },
};

export interface ResolvedModel {
  provider: ProviderId;
  modelId: string;
  model: LanguageModelV1;
  timeoutMs: number;
  jsonMode: boolean;
  /** Free endpoints may log prompts: never send private code to them. */
  free: boolean;
}

export const isProvider = (v: string): v is ProviderId => v in PROVIDERS;

/** Free OpenRouter models: the free router and any `:free` variant. */
export const isFreeModel = (provider: ProviderId, modelId: string) =>
  provider === 'openrouter' && (modelId === 'openrouter/free' || modelId.endsWith(':free'));

/**
 * Provider order for a task:
 * 1. AI_ORDER_<TASK> (e.g. AI_ORDER_PR=gemini,openrouter,ollama), else
 * 2. AI_ORDER (all tasks), else
 * 3. AI_PROVIDER first (default gemini), then the cloud providers. Local Ollama
 *    is only used when listed in an AI_ORDER variable.
 */
export function providerOrder(env: NodeJS.ProcessEnv, task: AiTask): ProviderId[] {
  const list = env[`AI_ORDER_${task.toUpperCase()}`] || env.AI_ORDER;
  if (list) {
    const ids = list.split(',').map((s) => s.trim().toLowerCase()).filter(isProvider);
    return [...new Set(ids)];
  }
  const preferred = (env.AI_PROVIDER ?? 'gemini').toLowerCase();
  const cloud: ProviderId[] = ['gemini', 'anthropic', 'openai', 'openrouter'];
  return [...(isProvider(preferred) ? [preferred] : []), ...cloud.filter((p) => p !== preferred)];
}

/** "a, b" -> ["a", "b"]: a provider can list several models, tried in order. */
const modelList = (value: string) => [...new Set(value.split(',').map((s) => s.trim()).filter(Boolean))];

const resolve = (cfg: ProviderConfig, env: NodeJS.ProcessEnv, modelId: string): ResolvedModel => ({
  provider: cfg.id,
  modelId,
  model: cfg.create(env, modelId),
  timeoutMs: cfg.timeoutMs,
  jsonMode: cfg.jsonMode,
  free: isFreeModel(cfg.id, modelId),
});

/**
 * The stronger model asked once when an answer is poor: AI_ESCALATION_MODEL as
 * "provider:model". Null when unset, unusable (no key), or free: free models are
 * picked at random and may log prompts, so they are never the stronger choice.
 */
export function resolveEscalation(env: NodeJS.ProcessEnv): ResolvedModel | null {
  const [, id = '', modelId = ''] = /^\s*(\w+):(.+?)\s*$/.exec(env.AI_ESCALATION_MODEL ?? '') ?? [];
  const provider = id.toLowerCase();
  if (!isProvider(provider) || !env[PROVIDERS[provider].enableEnv] || isFreeModel(provider, modelId)) return null;
  return resolve(PROVIDERS[provider], env, modelId);
}

/**
 * Models to try, in order. Providers that aren't switched on (no key / no model)
 * are skipped. A model setting may list several models (OPENROUTER_MODEL=a,b), and a
 * provider's optional fallback model (GEMINI_FALLBACK_MODEL) comes right after them.
 */
export function resolveModels(env: NodeJS.ProcessEnv = process.env, task: AiTask = 'review'): ResolvedModel[] {
  return providerOrder(env, task).flatMap((id) => {
    const cfg = PROVIDERS[id];
    if (!env[cfg.enableEnv]) return [];
    const ids = modelList(env[cfg.modelEnv] || cfg.defaultModel);
    const fallbackId = cfg.fallbackModelEnv ? env[cfg.fallbackModelEnv] : undefined;
    if (fallbackId && fallbackId.toLowerCase() !== 'none' && !ids.includes(fallbackId)) ids.push(fallbackId);
    return ids.map((m) => resolve(cfg, env, m));
  });
}

/** True when at least one provider is switched on. */
export const hasAnyProvider = (env: NodeJS.ProcessEnv) =>
  Object.values(PROVIDERS).some((p) => Boolean(env[p.enableEnv]));
