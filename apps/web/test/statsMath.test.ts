import { describe, expect, it } from 'vitest';
import { buildActivity, type ActivityReview } from '../src/lib/activity';
import { asIssues, feedbackLabel, formatDuration, percentChange, timeAgo } from '../src/lib/statsMath';

describe('feedbackLabel', () => {
  it('says how many comments were rated, and nothing when there are none', () => {
    expect(feedbackLabel({ comments: 0, up: 0, down: 0 })).toBe('');
    expect(feedbackLabel({ comments: 1, up: 0, down: 0 })).toBe('Feedback on 1 GitHub comment: none yet');
    expect(feedbackLabel({ comments: 12, up: 5, down: 1 })).toBe('Feedback on 12 GitHub comments: 5 useful, 1 not useful');
  });
});

describe('percentChange', () => {
  it('compares two periods', () => {
    expect(percentChange(14, 10)).toBe(40);
    expect(percentChange(5, 10)).toBe(-50);
    expect(percentChange(10, 3)).toBe(233.3);
  });
  it('has nothing to compare against when the previous period was empty', () => {
    expect(percentChange(7, 0)).toBeNull();
  });
});

describe('asIssues', () => {
  it('accepts arrays only', () => {
    expect(asIssues([{ severity: 'high' }])).toHaveLength(1);
    expect(asIssues('[]')).toEqual([]);
    expect(asIssues(null)).toEqual([]);
  });
});

const review = (over: Partial<ActivityReview>): ActivityReview => ({
  id: 'r1', status: 'done', language: 'javascript', detectedIssues: [], error: null,
  createdAt: new Date('2026-12-01T10:00:00Z'), finishedAt: new Date('2026-12-01T10:00:08Z'), authorName: 'Carl', ...over,
});

describe('buildActivity', () => {
  it('names pull request reviews by repo and number', () => {
    const [item] = buildActivity([review({ language: 'diff', repoFullName: 'acme/api', prNumber: 12 })]);
    expect(item.title).toBe('acme/api #12 review completed');
  });
  it('adds a critical item before the completed item', () => {
    const items = buildActivity([review({ detectedIssues: [{ severity: 'critical', description: 'SQL injection in query' }, { severity: 'low' }] })]);
    expect(items.map((i) => i.kind)).toEqual(['critical', 'success']);
    expect(items[0].title).toBe('SQL injection in query');
    expect(items[1].detail).toBe('2 issues · by Carl');
  });
  it('flags reviews with high-severity issues', () => {
    const [item] = buildActivity([review({ detectedIssues: [{ severity: 'high' }, { severity: 'high' }] })]);
    expect(item).toMatchObject({ kind: 'suggestion', badge: '2 high' });
  });
  it('reports failed reviews and skips unfinished ones', () => {
    const items = buildActivity([review({ id: 'a', status: 'failed' }), review({ id: 'b', status: 'queued' })]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'info', badge: 'Failed', title: 'JavaScript review failed' });
  });
  it('sorts newest first and respects the limit', () => {
    const items = buildActivity([
      review({ id: 'old', finishedAt: new Date('2026-11-01T00:00:00Z') }),
      review({ id: 'new', finishedAt: new Date('2026-12-02T00:00:00Z') }),
    ], 1);
    expect(items.map((i) => i.reviewId)).toEqual(['new']);
  });
});

describe('formatting', () => {
  const now = new Date('2026-12-04T12:00:00Z');
  it('timeAgo', () => {
    expect(timeAgo('2026-12-04T11:59:50Z', now)).toBe('just now');
    expect(timeAgo('2026-12-04T11:55:00Z', now)).toBe('5 minutes ago');
    expect(timeAgo('2026-12-04T09:00:00Z', now)).toBe('3 hours ago');
    expect(timeAgo('2026-12-03T10:00:00Z', now)).toBe('Yesterday');
    expect(timeAgo('2026-12-01T12:00:00Z', now)).toBe('3 days ago');
  });
  it('formatDuration', () => {
    expect(formatDuration(0)).toBe('—');
    expect(formatDuration(8129)).toBe('8.1s');
    expect(formatDuration(72_000)).toBe('1m 12s');
  });
});
