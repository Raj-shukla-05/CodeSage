import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { planWebhook, verifyWebhookSignature } from '../src/webhooks';

const sign = (secret: string, body: string) => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

describe('verifyWebhookSignature', () => {
  const body = '{"zen":"Keep it simple."}';
  it('accepts the right signature', () => {
    expect(verifyWebhookSignature('s3cret', body, sign('s3cret', body))).toBe(true);
  });
  it('rejects a wrong secret, changed body, missing or malformed header', () => {
    expect(verifyWebhookSignature('s3cret', body, sign('other', body))).toBe(false);
    expect(verifyWebhookSignature('s3cret', body + ' ', sign('s3cret', body))).toBe(false);
    expect(verifyWebhookSignature('s3cret', body, null)).toBe(false);
    expect(verifyWebhookSignature('s3cret', body, 'sha1=abc')).toBe(false);
    expect(verifyWebhookSignature('s3cret', body, 'sha256=short')).toBe(false);
    expect(verifyWebhookSignature('', body, sign('', body))).toBe(false);
  });
});

const pr = (over: Record<string, unknown> = {}, action = 'opened') => ({
  action,
  installation: { id: 7 },
  repository: { id: 99, full_name: 'me/repo' },
  pull_request: { number: 3, draft: false, state: 'open', title: 'Fix', user: { login: 'me' }, head: { sha: 'abc' }, base: { sha: 'def' }, ...over },
});

describe('planWebhook', () => {
  it('ignores ping and events without an installation', () => {
    expect(planWebhook('ping', { zen: 'x' })).toEqual({ kind: 'ignore', reason: 'ping' });
    expect(planWebhook('push', {}).kind).toBe('ignore');
  });

  it('handles installation deleted / suspend / unsuspend, ignores created', () => {
    expect(planWebhook('installation', { action: 'deleted', installation: { id: 7 } })).toEqual({ kind: 'installation_deleted', installationId: 7 });
    const s = planWebhook('installation', { action: 'suspend', installation: { id: 7, suspended_at: '2026-01-01T00:00:00Z' } });
    expect(s).toEqual({ kind: 'installation_suspended', installationId: 7, suspendedAt: new Date('2026-01-01T00:00:00Z') });
    expect(planWebhook('installation', { action: 'unsuspend', installation: { id: 7 } })).toEqual({ kind: 'installation_suspended', installationId: 7, suspendedAt: null });
    expect(planWebhook('installation', { action: 'created', installation: { id: 7 } }).kind).toBe('ignore');
  });

  it('syncs repositories on installation_repositories', () => {
    expect(
      planWebhook('installation_repositories', { action: 'removed', installation: { id: 7 }, repository_selection: 'selected', repositories_removed: [{ id: 1 }, { id: 2 }] }),
    ).toEqual({ kind: 'sync_repositories', installationId: 7, repositorySelection: 'selected', removedRepoIds: [1, 2] });
  });

  it('queues reviews for new code on open PRs only', () => {
    const plan = planWebhook('pull_request', pr());
    expect(plan).toEqual({
      kind: 'review_pull_request',
      job: { installationId: 7, repositoryId: 99, repoFullName: 'me/repo', number: 3, headSha: 'abc', baseSha: 'def', title: 'Fix', authorLogin: 'me', action: 'opened' },
    });
    expect(planWebhook('pull_request', pr({}, 'synchronize')).kind).toBe('review_pull_request');
    expect(planWebhook('pull_request', pr({}, 'closed')).kind).toBe('ignore');
    expect(planWebhook('pull_request', pr({}, 'labeled')).kind).toBe('ignore');
    expect(planWebhook('pull_request', pr({ draft: true })).kind).toBe('ignore');
    expect(planWebhook('pull_request', pr({ head: {} })).kind).toBe('ignore');
  });
});
