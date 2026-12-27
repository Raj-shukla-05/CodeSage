import { describe, expect, it } from 'vitest';
import { formatCost, formatUsd, summarizeCalls, summarizeCosts, usageLabel } from '../src/lib/aiCost';

describe('AI cost', () => {
  it('adds up every call, failed ones included', () => {
    const u = summarizeCalls([
      { inputTokens: 100, outputTokens: 50, costUsd: 0.001 },
      { inputTokens: null, outputTokens: null, costUsd: 0 },
      { inputTokens: 200, outputTokens: 60, costUsd: 0.002 },
    ])!;
    expect(u).toMatchObject({ calls: 3, tokens: 410, unknownCalls: 0 });
    expect(usageLabel(u)).toBe('410 tokens · $0.0030 · 3 AI calls');
  });
  it('has nothing to show without recorded calls', () => {
    expect(summarizeCalls([])).toBeNull();
  });
  it('never shows an unknown cost as free', () => {
    expect(formatCost({ costUsd: 0, unknownCalls: 1 })).toBe('Unknown');
    expect(formatCost({ costUsd: 0.5, unknownCalls: 1 })).toBe('$0.50+');
    expect(formatCost({ costUsd: 0, unknownCalls: 0 })).toBe('$0');
    expect(usageLabel({ calls: 1, tokens: 1200, costUsd: 0, unknownCalls: 1 })).toBe('1,200 tokens · cost unknown');
  });
  it('compares two periods and fills days without spending', () => {
    const now = new Date('2026-12-27T10:00:00Z');
    const row = (day: string, previous: boolean, cost: number, unknown = 0) => ({ day: new Date(`${day}T00:00:00Z`), previous, cost, unknown });
    const c = summarizeCosts([row('2026-12-27', false, 0.02), row('2026-12-26', false, 0.01, 1), row('2026-11-20', true, 0.02)], now, 30);
    expect(c.costUsd).toBeCloseTo(0.03);
    expect(c).toMatchObject({ unknownCalls: 1, change: 50 });
    expect(c.daily).toHaveLength(31);
    expect(c.daily.slice(-3)).toEqual([0, 0.01, 0.02]);
  });
  it('keeps tiny amounts readable', () => {
    expect([formatUsd(0.00001), formatUsd(0.0015), formatUsd(1.239)]).toEqual(['under $0.0001', '$0.0015', '$1.24']);
  });
});
