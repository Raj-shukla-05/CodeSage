import { prisma } from '@codesage/db';
import { summarizeCosts, type CostRow } from './aiCost';
import { DAY_MS, asIssues, isSerious, percentChange } from './statsMath';
import { buildActivity } from './activity';

const WINDOW_DAYS = 30;

interface Totals {
  reviews: number;
  issues: number;
  serious: number;
  avgMs: number;
}

interface DayRow {
  day: Date;
  reviews: number;
  issues: number;
  serious: number;
  avg_ms: number;
}

/**
 * Overview numbers for one workspace: last 30 days vs the 30 before, plus a
 * per-day series for the sparklines. All aggregation happens in Postgres.
 * Only finished reviews count. Cached results don't count toward review time.
 */
export async function getWorkspaceStats(organizationId: string, now = new Date()) {
  const currentStart = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const previousStart = new Date(now.getTime() - 2 * WINDOW_DAYS * DAY_MS);

  const [periods, days, allTime] = await Promise.all([
    prisma.$queryRaw<{ period: 'current' | 'previous'; reviews: number; issues: number; serious: number; avg_ms: number }[]>`
      SELECT CASE WHEN r."createdAt" >= ${currentStart} THEN 'current' ELSE 'previous' END AS period,
             count(*)::int AS reviews,
             coalesce(sum(jsonb_array_length(r."detectedIssues")), 0)::int AS issues,
             coalesce(sum((SELECT count(*) FROM jsonb_array_elements(r."detectedIssues") e
                           WHERE e->>'severity' IN ('critical', 'high'))), 0)::int AS serious,
             coalesce(avg(r."durationMs") FILTER (WHERE NOT r.cached AND r."durationMs" > 0), 0)::int AS avg_ms
      FROM review r
      WHERE r."organizationId" = ${organizationId}
        AND r.status = 'done'
        AND jsonb_typeof(r."detectedIssues") = 'array'
        AND r."createdAt" >= ${previousStart}
      GROUP BY 1`,
    prisma.$queryRaw<DayRow[]>`
      WITH days AS (
        SELECT generate_series(date_trunc('day', ${currentStart}::timestamp), date_trunc('day', ${now}::timestamp), interval '1 day') AS day
      )
      SELECT d.day,
             count(r.id)::int AS reviews,
             coalesce(sum(jsonb_array_length(r."detectedIssues")), 0)::int AS issues,
             coalesce(sum((SELECT count(*) FROM jsonb_array_elements(r."detectedIssues") e
                           WHERE e->>'severity' IN ('critical', 'high'))), 0)::int AS serious,
             coalesce(avg(r."durationMs") FILTER (WHERE NOT r.cached AND r."durationMs" > 0), 0)::int AS avg_ms
      FROM days d
      LEFT JOIN review r
        ON r."organizationId" = ${organizationId}
       AND r.status = 'done'
       AND jsonb_typeof(r."detectedIssues") = 'array'
       AND date_trunc('day', r."createdAt") = d.day
      GROUP BY d.day
      ORDER BY d.day`,
    prisma.review.count({ where: { organizationId, status: 'done' } }),
  ]);

  const empty: Totals = { reviews: 0, issues: 0, serious: 0, avgMs: 0 };
  const pick = (p: 'current' | 'previous'): Totals => {
    const row = periods.find((r) => r.period === p);
    return row ? { reviews: row.reviews, issues: row.issues, serious: row.serious, avgMs: row.avg_ms } : empty;
  };
  const current = pick('current');
  const previous = pick('previous');

  return {
    windowDays: WINDOW_DAYS,
    totalReviewsAllTime: allTime,
    current,
    previous,
    change: {
      reviews: percentChange(current.reviews, previous.reviews),
      issues: percentChange(current.issues, previous.issues),
      serious: percentChange(current.serious, previous.serious),
      avgMs: percentChange(current.avgMs, previous.avgMs),
    },
    daily: days.map((d) => ({ day: d.day.toISOString().slice(0, 10), reviews: d.reviews, issues: d.issues, serious: d.serious, avgMs: d.avg_ms })),
  };
}

/**
 * AI spending in a workspace over the same windows as the stats above. Counts
 * every call, also for failed or deleted reviews.
 */
export async function getWorkspaceCosts(organizationId: string, now = new Date()) {
  const currentStart = new Date(now.getTime() - WINDOW_DAYS * DAY_MS);
  const previousStart = new Date(now.getTime() - 2 * WINDOW_DAYS * DAY_MS);
  const rows = await prisma.$queryRaw<CostRow[]>`
    SELECT date_trunc('day', "createdAt") AS day,
           "createdAt" < ${currentStart} AS previous,
           coalesce(sum("costUsd"), 0)::float8 AS cost,
           (count(*) FILTER (WHERE "costUsd" IS NULL))::int AS unknown
    FROM ai_call
    WHERE "organizationId" = ${organizationId} AND "createdAt" >= ${previousStart}
    GROUP BY 1, 2`;
  return summarizeCosts(rows, now, WINDOW_DAYS);
}

/** 👍/👎 on the comments CodeSage posted on GitHub in the last 30 days. */
export async function getWorkspaceFeedback(organizationId: string, now = new Date()) {
  const { _count, _sum } = await prisma.reviewCommentFeedback.aggregate({
    where: { organizationId, postedAt: { gte: new Date(now.getTime() - WINDOW_DAYS * DAY_MS) } },
    _count: true,
    _sum: { up: true, down: true },
  });
  return { comments: _count, up: _sum.up ?? 0, down: _sum.down ?? 0 };
}

/** Latest finished reviews in a workspace, for the "Recent reviews" table. */
export async function getRecentReviews(organizationId: string, take = 8) {
  const rows = await prisma.review.findMany({
    where: { organizationId, status: 'done' },
    orderBy: { createdAt: 'desc' },
    take,
    select: {
      id: true,
      language: true,
      repoFullName: true,
      prNumber: true,
      prTitle: true,
      detectedIssues: true,
      durationMs: true,
      createdAt: true,
      user: { select: { name: true } },
    },
  });
  return rows.map((r) => {
    const issues = asIssues(r.detectedIssues);
    return {
      id: r.id,
      language: r.language,
      repoFullName: r.repoFullName,
      prNumber: r.prNumber,
      prTitle: r.prTitle,
      issues: issues.length,
      serious: issues.filter(isSerious).length,
      critical: issues.filter((i) => i.severity === 'critical').length,
      durationMs: r.durationMs,
      author: r.user?.name ?? 'Deleted user',
      createdAt: r.createdAt.toISOString(),
    };
  });
}

/** Feed of recent review events in a workspace (completed, critical findings, failures). */
export async function getActivity(organizationId: string, limit = 10) {
  const rows = await prisma.review.findMany({
    where: { organizationId, status: { in: ['done', 'failed'] } },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      status: true,
      language: true,
      repoFullName: true,
      prNumber: true,
      detectedIssues: true,
      error: true,
      createdAt: true,
      finishedAt: true,
      user: { select: { name: true } },
    },
  });
  return buildActivity(rows.map(({ user, ...r }) => ({ ...r, authorName: user?.name ?? 'Deleted user' })), limit);
}
