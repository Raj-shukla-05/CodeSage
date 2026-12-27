/**
 * Rate limiting shared by the web app and the worker. No Redis import, so it can be unit tested.
 *
 * Fixed windows: a counter per (rule, who) that starts at the first hit and
 * expires after `windowMs`. A rule can have several windows (e.g. per minute
 * and per day); every window must have room for the request to pass.
 */

export type Window = { limit: number; windowMs: number; label: string };

export type LimitResult =
  | { ok: true }
  | { ok: false; retryAfterMs: number; window: Window };

/** Increments a counter and returns its new count and remaining lifetime. */
export interface CounterStore {
  hit(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }>;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export async function checkLimits(store: CounterStore, key: string, windows: Window[]): Promise<LimitResult> {
  let blocked: { retryAfterMs: number; window: Window } | null = null;
  for (const w of windows) {
    const { count, ttlMs } = await store.hit(`${key}:${w.windowMs}`, w.windowMs);
    if (count > w.limit) {
      const retryAfterMs = ttlMs > 0 ? ttlMs : w.windowMs;
      // If several windows are full, report the one that frees up last.
      if (!blocked || retryAfterMs > blocked.retryAfterMs) blocked = { retryAfterMs, window: w };
    }
  }
  return blocked ? { ok: false, ...blocked } : { ok: true };
}

/** In-process counters: used when Redis is unreachable, and in tests. */
export class MemoryStore implements CounterStore {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(private now: () => number = Date.now) {}

  async hit(key: string, windowMs: number) {
    const now = this.now();
    let entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      this.hits.set(key, entry);
      if (this.hits.size > 10_000) this.sweep(now);
    }
    entry.count += 1;
    return { count: entry.count, ttlMs: entry.resetAt - now };
  }

  private sweep(now: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
  }
}

/** The one Redis command we need; both ioredis and BullMQ's connections have it. */
interface RedisEval {
  eval(script: string, keys: number, key: string, arg: number): Promise<unknown>;
}

// INCR and set the expiry on first hit, atomically; return count and ms left.
const HIT_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {c, redis.call('PTTL', KEYS[1])}`;

export class RedisStore implements CounterStore {
  constructor(private redis: RedisEval) {}
  async hit(key: string, windowMs: number) {
    const [count, ttlMs] = (await this.redis.eval(HIT_SCRIPT, 1, `rl:${key}`, windowMs)) as [number, number];
    return { count, ttlMs };
  }
}
