import { describe, expect, it } from 'vitest';
import { authRuleFor, checkLimits, clientIp, formatWait, MemoryStore, MINUTE, DAY, PLAN_REVIEW_LIMITS } from '../src/lib/rateLimitCore';

function clock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('checkLimits', () => {
  it('allows up to the limit, then blocks with a retry time', async () => {
    const c = clock();
    const store = new MemoryStore(c.now);
    const w = [{ limit: 3, windowMs: MINUTE, label: 'per minute' }];
    for (let i = 0; i < 3; i++) expect((await checkLimits(store, 'k', w)).ok).toBe(true);
    c.advance(20_000);
    const r = await checkLimits(store, 'k', w);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.retryAfterMs).toBe(40_000);
  });

  it('resets after the window', async () => {
    const c = clock();
    const store = new MemoryStore(c.now);
    const w = [{ limit: 1, windowMs: MINUTE, label: 'per minute' }];
    await checkLimits(store, 'k', w);
    expect((await checkLimits(store, 'k', w)).ok).toBe(false);
    c.advance(MINUTE);
    expect((await checkLimits(store, 'k', w)).ok).toBe(true);
  });

  it('keeps keys separate', async () => {
    const store = new MemoryStore();
    const w = [{ limit: 1, windowMs: MINUTE, label: 'per minute' }];
    await checkLimits(store, 'a', w);
    expect((await checkLimits(store, 'b', w)).ok).toBe(true);
  });

  it('enforces the daily cap even when the minute window has room', async () => {
    const c = clock();
    const store = new MemoryStore(c.now);
    const free = PLAN_REVIEW_LIMITS.free;
    let passed = 0;
    for (let i = 0; i < 60; i++) {
      if ((await checkLimits(store, 'u', free)).ok) passed++;
      c.advance(10 * MINUTE);
    }
    expect(passed).toBe(50);
    const r = await checkLimits(store, 'u', free);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.window.windowMs).toBe(DAY);
      expect(r.retryAfterMs).toBeGreaterThan(0);
    }
  });
});

describe('helpers', () => {
  it('formats waits', () => {
    expect(formatWait(400)).toBe('1s');
    expect(formatWait(40_000)).toBe('40s');
    expect(formatWait(5 * MINUTE)).toBe('5 min');
    expect(formatWait(3 * 60 * MINUTE)).toBe('3 h');
  });

  it('reads the client IP', () => {
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
    expect(clientIp(h({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }))).toBe('1.2.3.4');
    expect(clientIp(h({ 'x-real-ip': '5.6.7.8' }))).toBe('5.6.7.8');
    expect(clientIp(h({}))).toBe('unknown');
  });

  it('matches auth paths', () => {
    expect(authRuleFor('/sign-in/email')?.name).toBe('sign-in');
    expect(authRuleFor('/organization/invite-member')?.name).toBe('invite');
    expect(authRuleFor('/get-session')).toBeNull();
  });
});
