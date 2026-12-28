import { createHash } from 'node:crypto';
import type { ResolvedModel } from '@codesage/ai';

type Model = ResolvedModel['model'];
type Answer = Awaited<ReturnType<Model['doGenerate']>>;

export interface LastAnswer {
  durationMs: number;
  saved: boolean;
  /** HTTP status; null when there was none (saved, or timed out). */
  status: number | null;
}

export interface SavedAnswer {
  answer: Answer;
  durationMs: number;
}

export interface MeterDeps {
  read: (key: string) => SavedAnswer | null;
  write: (key: string, saved: SavedAnswer) => void;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** Time between the starts of two requests. */
  gapMs: number;
  maxRequests: number;
  /** Told about every answer or failure. */
  onDone?: (last: LastAnswer) => void;
}

export class RequestCapError extends Error {}

export interface Meter {
  model: ResolvedModel;
  /** Real requests sent, the SDK's own retries included. */
  requests: () => number;
  /** How the last question was answered. */
  last: () => LastAnswer;
}

/**
 * Sits below the AI SDK, so it sees every real request: keeps them apart, stops at the
 * cap, and saves each answer under everything that was sent (prompt, schema, settings).
 * Changing the prompt asks again; changing only our filter costs nothing.
 */
export function meterModel(resolved: ResolvedModel, deps: MeterDeps): Meter {
  let requests = 0;
  let lastStart = -Infinity;
  let last: LastAnswer = { durationMs: 0, saved: false, status: null };
  const done = (l: LastAnswer) => {
    last = l;
    deps.onDone?.(l);
  };
  const inner = resolved.model;

  const doGenerate: Model['doGenerate'] = async (options) => {
    const { abortSignal: _signal, headers: _headers, ...sent } = options;
    const key = createHash('sha256').update(JSON.stringify([resolved.provider, resolved.modelId, sent])).digest('hex').slice(0, 32);
    const saved = deps.read(key);
    if (saved) {
      done({ durationMs: saved.durationMs, saved: true, status: null });
      // Saved as JSON, which turns the date (sent by Groq, not by Gemini) into text.
      const { response } = saved.answer;
      return response?.timestamp ? { ...saved.answer, response: { ...response, timestamp: new Date(response.timestamp) } } : saved.answer;
    }
    if (requests >= deps.maxRequests) throw new RequestCapError(`stopped at the cap of ${deps.maxRequests} requests`);
    const wait = lastStart + deps.gapMs - deps.now();
    if (wait > 0) await deps.sleep(wait);
    requests++;
    lastStart = deps.now();
    try {
      const answer = await inner.doGenerate(options);
      const durationMs = deps.now() - lastStart;
      done({ durationMs, saved: false, status: 200 });
      deps.write(key, { answer, durationMs });
      return answer;
    } catch (err) {
      const status = (err as { statusCode?: unknown }).statusCode;
      done({ durationMs: deps.now() - lastStart, saved: false, status: typeof status === 'number' ? status : null });
      throw err;
    }
  };

  const model = new Proxy(inner, {
    get: (target, prop) => {
      if (prop === 'doGenerate') return doGenerate;
      const value: unknown = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { model: { ...resolved, model }, requests: () => requests, last: () => last };
}
