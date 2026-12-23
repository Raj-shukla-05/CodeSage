/** Builds the Overview activity feed (pure), unit-tested in test/statsMath.test.ts. */
import { reviewLabel } from './prReview';
import { asIssues, isSerious, issueLabel } from './statsMath';

export type ActivityKind = 'critical' | 'success' | 'suggestion' | 'info';

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  title: string;
  detail: string;
  badge: string;
  at: string; // ISO date
  reviewId: string;
}

export interface ActivityReview {
  id: string;
  status: string;
  language: string;
  repoFullName?: string | null;
  prNumber?: number | null;
  detectedIssues: unknown;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
  authorName: string;
}

/**
 * Turns recent reviews into feed items: one per finished/failed review, plus a
 * separate "critical issue" item when a review found something critical.
 */
export function buildActivity(reviews: ActivityReview[], limit = 10): ActivityItem[] {
  const items: ActivityItem[] = [];
  for (const r of reviews) {
    const at = (r.finishedAt ?? r.createdAt).toISOString();
    const label = reviewLabel(r);
    if (r.status === 'failed') {
      items.push({ id: `${r.id}:failed`, kind: 'info', title: `${label} review failed`, detail: `by ${r.authorName}`, badge: 'Failed', at, reviewId: r.id });
      continue;
    }
    if (r.status !== 'done') continue;
    const issues = asIssues(r.detectedIssues);
    const critical = issues.find((i) => i.severity === 'critical');
    if (critical) {
      items.push({
        id: `${r.id}:critical`,
        kind: 'critical',
        title: critical.description ? truncate(critical.description, 70) : 'Critical issue found',
        detail: `${label} review by ${r.authorName}`,
        badge: 'Critical',
        at,
        reviewId: r.id,
      });
    }
    const serious = issues.filter(isSerious).length;
    items.push({
      id: `${r.id}:done`,
      kind: serious > 0 && !critical ? 'suggestion' : 'success',
      title: `${label} review completed`,
      detail: `${issueLabel(issues.length)} · by ${r.authorName}`,
      badge: serious > 0 && !critical ? `${serious} high` : 'Done',
      at,
      reviewId: r.id,
    });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
