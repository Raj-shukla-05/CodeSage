/**
 * Rate limiting logic with no Next.js or Redis imports, so it can be unit tested.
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

/** "40s", "12 min", "3 h" — for "try again in …" messages. */
export function formatWait(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.ceil(m / 60)} h`;
}

// ---- Plans and rules ----------------------------------------------------

export type Plan = 'free' | 'pro';

/** Review limits per plan. Billing (Phase 5) will assign plans; everyone is free for now. */
export const PLAN_REVIEW_LIMITS: Record<Plan, Window[]> = {
  free: [
    { limit: 10, windowMs: MINUTE, label: 'per minute' },
    { limit: 50, windowMs: DAY, label: 'per day' },
  ],
  pro: [
    { limit: 30, windowMs: MINUTE, label: 'per minute' },
    { limit: 1000, windowMs: DAY, label: 'per day' },
  ],
};

/** Pull request reviews per repository. On a public one anybody can open pull requests, and each review costs money. */
export const PR_REVIEW_LIMIT: Window[] = [{ limit: 50, windowMs: DAY, label: 'per day' }];

/** Per-IP limits on Better Auth endpoints (path after /api/auth). */
export const AUTH_IP_LIMITS: { paths: string[]; name: string; windows: Window[] }[] = [
  { name: 'sign-in', paths: ['/sign-in/email', '/sign-in/social'], windows: [{ limit: 10, windowMs: MINUTE, label: 'per minute' }] },
  { name: 'sign-up', paths: ['/sign-up/email'], windows: [{ limit: 5, windowMs: HOUR, label: 'per hour' }] },
  {
    name: 'email-links',
    paths: ['/request-password-reset', '/forget-password', '/send-verification-email', '/change-email'],
    windows: [{ limit: 5, windowMs: HOUR, label: 'per hour' }],
  },
  { name: 'invite', paths: ['/organization/invite-member'], windows: [{ limit: 20, windowMs: HOUR, label: 'per hour' }] },
];

export function authRuleFor(path: string) {
  return AUTH_IP_LIMITS.find((r) => r.paths.includes(path)) ?? null;
}

/** Client IP from proxy headers (Vercel and most proxies set x-forwarded-for). */
export function clientIp(h: { get(name: string): string | null }): string {
  const fwd = h.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]!.trim() || 'unknown';
  return h.get('x-real-ip')?.trim() || 'unknown';
}
