/** Pure helpers for AI usage numbers (no database), unit-tested in test/aiCost.test.ts. */

import { DAY_MS, percentChange } from './statsMath';

export interface AiCallRow {
  inputTokens: number | null;
  outputTokens: number | null;
  /** Null = unknown. Prisma decimals are converted first. */
  costUsd: number | null;
}

export interface AiUsage {
  calls: number;
  tokens: number;
  costUsd: number;
  /** Calls whose cost we don't know: the real total may be higher. */
  unknownCalls: number;
}

/** Adds up every AI call of a review; null when none were recorded (older or cached reviews). */
export function summarizeCalls(rows: AiCallRow[]): AiUsage | null {
  if (rows.length === 0) return null;
  return rows.reduce<AiUsage>(
    (sum, r) => ({
      calls: sum.calls + 1,
      tokens: sum.tokens + (r.inputTokens ?? 0) + (r.outputTokens ?? 0),
      costUsd: sum.costUsd + (r.costUsd ?? 0),
      unknownCalls: sum.unknownCalls + (r.costUsd === null ? 1 : 0),
    }),
    { calls: 0, tokens: 0, costUsd: 0, unknownCalls: 0 },
  );
}

/** One day of spending, split where the current period starts. */
export interface CostRow {
  day: Date;
  previous: boolean;
  cost: number;
  unknown: number;
}

/** Spending in the current period against the one before, plus a value per day for the graph. */
export function summarizeCosts(rows: CostRow[], now: Date, windowDays: number) {
  const current = rows.filter((r) => !r.previous);
  const total = (list: CostRow[]) => list.reduce((sum, r) => sum + r.cost, 0);
  const perDay = new Map(current.map((r) => [r.day.toISOString().slice(0, 10), r.cost]));
  return {
    costUsd: total(current),
    unknownCalls: current.reduce((sum, r) => sum + r.unknown, 0),
    change: percentChange(total(current), total(rows.filter((r) => r.previous))),
    daily: Array.from({ length: windowDays + 1 }, (_, i) => perDay.get(new Date(now.getTime() - (windowDays - i) * DAY_MS).toISOString().slice(0, 10)) ?? 0),
  };
}

/** "$1.24", "$0.0015", "under $0.0001", "$0" */
export function formatUsd(usd: number): string {
  if (usd === 0) return '$0';
  if (usd < 0.0001) return 'under $0.0001';
  return `$${usd.toFixed(usd < 0.1 ? 4 : 2)}`;
}

/** A cost that admits what it doesn't know: "$0.0015", "$0.0015+", "Unknown". */
export function formatCost(u: Pick<AiUsage, 'costUsd' | 'unknownCalls'>): string {
  if (u.unknownCalls === 0) return formatUsd(u.costUsd);
  return u.costUsd > 0 ? `${formatUsd(u.costUsd)}+` : 'Unknown';
}

/** "1,262 tokens · $0.0015 · 2 AI calls" */
export function usageLabel(u: AiUsage): string {
  const cost = formatCost(u);
  return [`${u.tokens.toLocaleString('en-US')} tokens`, cost === 'Unknown' ? 'cost unknown' : cost, ...(u.calls > 1 ? [`${u.calls} AI calls`] : [])].join(' · ');
}
