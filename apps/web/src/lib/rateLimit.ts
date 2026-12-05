import { NextResponse } from 'next/server';
import { createRedis } from '@codesage/queue';
import type { Redis } from 'ioredis';
import { log } from './logger';
import {
  checkLimits,
  formatWait,
  MemoryStore,
  PLAN_REVIEW_LIMITS,
  type CounterStore,
  type LimitResult,
  type Plan,
  type Window,
} from './rateLimitCore';

// INCR and set the expiry on first hit, atomically; return count and ms left.
const HIT_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {c, redis.call('PTTL', KEYS[1])}`;

class RedisStore implements CounterStore {
  constructor(private redis: Redis) {}
  async hit(key: string, windowMs: number) {
    const [count, ttlMs] = (await this.redis.eval(HIT_SCRIPT, 1, `rl:${key}`, windowMs)) as [number, number];
    return { count, ttlMs };
  }
}

// One connection per server process (kept on globalThis so dev reloads reuse it).
// Fails fast instead of queueing commands, so a Redis outage can't stall requests.
const g = globalThis as unknown as { __rlRedis?: Redis; __rlMemory?: MemoryStore };
function redis() {
  g.__rlRedis ??= createRedis({ maxRetriesPerRequest: 1, enableOfflineQueue: false, commandTimeout: 500 });
  return g.__rlRedis;
}
const memory = (g.__rlMemory ??= new MemoryStore());

let lastWarn = 0;
/** Checks limits in Redis; if Redis is down, falls back to this process's memory. */
export async function limit(key: string, windows: Window[]): Promise<LimitResult> {
  try {
    return await checkLimits(new RedisStore(redis()), key, windows);
  } catch (err) {
    if (Date.now() - lastWarn > 60_000) {
      lastWarn = Date.now();
      log.warn({ err: err instanceof Error ? err.message : String(err) }, 'rate limit: Redis unavailable, using in-memory counters');
    }
    return checkLimits(memory, key, windows);
  }
}

/** The user's plan. Everyone is on free until billing exists. */
export function planFor(_user: { id: string }): Plan {
  return 'free';
}

export function reviewLimit(user: { id: string }) {
  return limit(`review:user:${user.id}`, PLAN_REVIEW_LIMITS[planFor(user)]);
}

/**
 * 429 with Retry-After. Includes both `error` (our API shape) and `message`
 * (what the Better Auth client reads) so either client shows the text.
 */
export function tooManyRequests(result: Extract<LimitResult, { ok: false }>, what = 'requests') {
  const wait = formatWait(result.retryAfterMs);
  const message = `Limit reached (${result.window.limit} ${what} ${result.window.label}). Try again in ${wait}.`;
  return NextResponse.json(
    { success: false, error: message, message, code: 'RATE_LIMITED', retryAfter: Math.ceil(result.retryAfterMs / 1000) },
    { status: 429, headers: { 'Retry-After': String(Math.ceil(result.retryAfterMs / 1000)) } },
  );
}
