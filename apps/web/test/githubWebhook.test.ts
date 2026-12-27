import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { handleGithubWebhook, type WebhookDeps } from '../src/lib/githubWebhook';

const secret = 'whsec';
const sign = (body: string) => 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

function setup(over: Partial<WebhookDeps> = {}) {
  const seen = new Set<string>();
  const deps: WebhookDeps = {
    secret,
    recordDelivery: vi.fn(async (d) => (seen.has(d.id) ? false : (seen.add(d.id), true))),
    forgetDelivery: vi.fn(async (id) => void seen.delete(id)),
    findInstallation: vi.fn(async (id) => (id === 7 ? { id: 7, suspendedAt: null } : null)),
    deleteInstallation: vi.fn(async () => {}),
    setSuspended: vi.fn(async () => {}),
    syncRepositories: vi.fn(async () => 2),
    hasRepository: vi.fn(async (_i, repo) => repo === 99),
    allowPrReview: vi.fn(async () => true),
    enqueuePrReview: vi.fn(async () => ({})),
    repliesEnabled: vi.fn(async () => true),
    allowQuestion: vi.fn(async () => true),
    enqueueReply: vi.fn(async () => ({})),
    enqueueFeedback: vi.fn(async () => ({})),
    log: { info: vi.fn(), warn: vi.fn() },
    ...over,
  };
  return deps;
}

const send = (deps: WebhookDeps, event: string, payload: unknown, deliveryId = 'd1', signature?: string) => {
  const rawBody = JSON.stringify(payload);
  return handleGithubWebhook({ rawBody, event, deliveryId, signature: signature ?? sign(rawBody) }, deps);
};

const prOpened = (repoId = 99) => ({
  action: 'opened',
  installation: { id: 7 },
  repository: { id: repoId, full_name: 'me/repo' },
  pull_request: { number: 3, state: 'open', draft: false, title: 'T', user: { login: 'me' }, head: { sha: 'h' }, base: { sha: 'b' } },
});

describe('handleGithubWebhook', () => {
  it('rejects a bad signature before storing anything', async () => {
    const deps = setup();
    const res = await send(deps, 'ping', {}, 'd1', 'sha256=' + '0'.repeat(64));
    expect(res.status).toBe(401);
    expect(deps.recordDelivery).not.toHaveBeenCalled();
  });

  it('queues an opened PR once; a redelivery is a no-op', async () => {
    const deps = setup();
    const first = await send(deps, 'pull_request', prOpened());
    expect(first.body.result).toBe('pull request queued');
    expect(deps.enqueuePrReview).toHaveBeenCalledWith(expect.objectContaining({ number: 3, headSha: 'h', deliveryId: 'd1' }));
    const again = await send(deps, 'pull_request', prOpened());
    expect(again.body.result).toBe('duplicate');
    expect(deps.enqueuePrReview).toHaveBeenCalledTimes(1);
  });

  it('skips PRs on repos or installations we do not know', async () => {
    const deps = setup();
    expect((await send(deps, 'pull_request', prOpened(5), 'a')).body.result).toBe('ignored: repository not connected');
    expect((await send(deps, 'pull_request', { ...prOpened(), installation: { id: 8 } }, 'b')).body.result).toBe('ignored: installation not linked');
    const suspended = setup({ findInstallation: async () => ({ id: 7, suspendedAt: new Date() }) });
    expect((await send(suspended, 'pull_request', prOpened(), 'c')).body.result).toBe('ignored: installation suspended');
    expect(deps.enqueuePrReview).not.toHaveBeenCalled();
  });

  it('stops queueing once the repository used up its daily reviews', async () => {
    const deps = setup({ allowPrReview: async () => false });
    expect((await send(deps, 'pull_request', prOpened())).body.result).toBe('ignored: daily review limit reached');
    expect(deps.enqueuePrReview).not.toHaveBeenCalled();
  });

  it('reads the reactions when a pull request is closed', async () => {
    const deps = setup();
    expect((await send(deps, 'pull_request', { ...prOpened(), action: 'closed' })).body.result).toBe('feedback queued');
    expect(deps.enqueueFeedback).toHaveBeenCalledWith(expect.objectContaining({ number: 3 }), 'd1');
    expect(deps.enqueuePrReview).not.toHaveBeenCalled();
    expect((await send(deps, 'pull_request', { ...prOpened(5), action: 'closed' }, 'd2')).body.result).toBe('ignored: repository not connected');
  });

  it('queues questions only where answers are on, and not too many', async () => {
    const question = {
      action: 'created', installation: { id: 7 }, repository: { id: 99, full_name: 'me/repo' }, issue: { number: 3, title: 'T', state: 'open', pull_request: {} },
      comment: { id: 1, body: '/codesage why?', html_url: 'u', created_at: 'c', user: { login: 'dev', id: 5, type: 'User' } },
    };
    const on = setup();
    expect((await send(on, 'issue_comment', question)).body.result).toBe('question queued');
    expect(on.allowQuestion).toHaveBeenCalledWith(5);
    expect(on.enqueueReply).toHaveBeenCalledWith(expect.objectContaining({ question: 'why?', threadId: null }));
    const off = setup({ repliesEnabled: async () => false });
    expect((await send(off, 'issue_comment', question)).body.result).toBe('ignored: replies are off');
    const busy = setup({ allowQuestion: async () => false });
    expect((await send(busy, 'issue_comment', question)).body.result).toBe('ignored: too many questions');
    for (const d of [off, busy]) expect(d.enqueueReply).not.toHaveBeenCalled();
  });

  it('removes, suspends and syncs installations', async () => {
    const deps = setup();
    await send(deps, 'installation', { action: 'deleted', installation: { id: 7 } }, 'a');
    expect(deps.deleteInstallation).toHaveBeenCalledWith(7);
    await send(deps, 'installation', { action: 'suspend', installation: { id: 7, suspended_at: '2026-01-01T00:00:00Z' } }, 'b');
    expect(deps.setSuspended).toHaveBeenCalledWith(7, new Date('2026-01-01T00:00:00Z'));
    const r = await send(deps, 'installation_repositories', { action: 'removed', installation: { id: 7 }, repository_selection: 'selected', repositories_removed: [{ id: 1 }] }, 'c');
    expect(r.body.result).toBe('repositories synced (2)');
    expect(deps.syncRepositories).toHaveBeenCalledWith(7, 'selected', [1]);
  });

  it('forgets the delivery when handling fails, so a retry works', async () => {
    const deps = setup({ enqueuePrReview: vi.fn().mockRejectedValueOnce(new Error('redis down')).mockResolvedValue({}) });
    await expect(send(deps, 'pull_request', prOpened())).rejects.toThrow('redis down');
    expect((await send(deps, 'pull_request', prOpened())).body.result).toBe('pull request queued');
  });
});
