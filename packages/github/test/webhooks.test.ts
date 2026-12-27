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

  describe('questions', () => {
    const user = { login: 'dev', id: 5, type: 'User' };
    const comment = (over: object = {}) => ({ id: 6000000001, body: '/codesage why?', html_url: 'https://github.com/c', created_at: '2026-12-27T00:00:00Z', user, ...over });
    const base = { action: 'created', installation: { id: 7 }, repository: { id: 99, full_name: 'me/repo' } };
    const talk = (over: object = {}, c: object = {}) => planWebhook('issue_comment', { ...base, issue: { number: 3, title: 'Fix', state: 'open', pull_request: {} }, comment: comment(c), ...over });

    it('answers in the main conversation and in the right thread', () => {
      expect(talk()).toEqual({
        kind: 'answer_question', installationId: 7, authorId: 5,
        job: { installationId: 7, repositoryId: 99, repoFullName: 'me/repo', number: 3, prTitle: 'Fix', commentId: 6000000001, commentUrl: 'https://github.com/c', createdAt: '2026-12-27T00:00:00Z', threadId: null, question: 'why?', authorLogin: 'dev' },
      });
      const onDiff = (c: object) => planWebhook('pull_request_review_comment', { ...base, pull_request: { number: 3, title: 'Fix', state: 'open' }, comment: comment(c) });
      expect(onDiff({ in_reply_to_id: 42 })).toMatchObject({ job: { threadId: 42 } });
      expect(onDiff({})).toMatchObject({ job: { threadId: 6000000001 } });
    });

    it('ignores edits, issues, closed pull requests, bots and other comments', () => {
      const reasons = [
        talk({ action: 'edited' }),
        talk({ issue: { number: 3, state: 'open' } }),
        talk({ issue: { number: 3, state: 'closed', pull_request: {} } }),
        talk({}, { user: { ...user, type: 'Bot' } }),
        talk({}, { body: 'thanks' }),
      ].map((p) => p.kind === 'ignore' && p.reason);
      expect(reasons).toEqual(['comment.edited', 'comment on an issue', 'not open', 'comment by a bot', 'comment without a question']);
    });
  });

  it('queues reviews for new code on open PRs only', () => {
    const plan = planWebhook('pull_request', pr());
    expect(plan).toEqual({
      kind: 'review_pull_request',
      job: { installationId: 7, repositoryId: 99, repoFullName: 'me/repo', number: 3, headSha: 'abc', baseSha: 'def', title: 'Fix', authorLogin: 'me', action: 'opened' },
    });
    expect(planWebhook('pull_request', pr({}, 'synchronize')).kind).toBe('review_pull_request');
    expect(planWebhook('pull_request', pr({ state: 'closed' }, 'closed'))).toEqual({ kind: 'read_feedback', installationId: 7, job: { installationId: 7, repositoryId: 99, repoFullName: 'me/repo', number: 3 } });
    expect(planWebhook('pull_request', pr({}, 'labeled')).kind).toBe('ignore');
    expect(planWebhook('pull_request', pr({ draft: true })).kind).toBe('ignore');
    expect(planWebhook('pull_request', pr({ head: {} })).kind).toBe('ignore');
  });
});
