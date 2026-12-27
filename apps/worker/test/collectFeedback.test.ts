import { describe, expect, it, vi } from 'vitest';
import type { DiffComment } from '@codesage/github';
import { collectFeedback, type CommentFeedback, type FeedbackDeps } from '../src/pr/collectFeedback';

const job = { installationId: 7, repositoryId: 9, repoFullName: 'acme/app', number: 1 };
const comment = (id: number, over: Partial<DiffComment> = {}): DiffComment => ({ id, path: 'a.ts', line: 1, user: { login: 'codesage[bot]' }, body: '**High · Bug: Oops**', created_at: '2026-12-26T00:00:00Z', reactions: { '+1': 0, '-1': 0 }, ...over });

function run(comments: DiffComment[], votes: { login: string; up: boolean }[] = []) {
  const saved: CommentFeedback[] = [];
  const github: FeedbackDeps['github'] = {
    botLogin: 'codesage[bot]',
    reviewComments: async () => comments,
    commentVotes: vi.fn(async () => votes),
    canWrite: vi.fn(async (_i, _r, login) => !login.startsWith('stranger')),
  };
  return { github, saved, done: collectFeedback(job, { github, save: async (f) => void saved.push(f) }) };
}

describe('collectFeedback', () => {
  it('stores our findings only, zeros included, without extra requests for those', async () => {
    const t = run([comment(5058809045), comment(2, { user: { login: 'dev' } }), comment(3, { in_reply_to_id: 1 }), comment(4, { body: 'hello' })]);
    expect(await t.done).toBe(1);
    expect(t.saved).toEqual([{ commentId: 5058809045, category: 'bug', severity: 'high', up: 0, down: 0, postedAt: new Date('2026-12-26T00:00:00Z') }]);
    expect(t.github.commentVotes).not.toHaveBeenCalled();
  });
  it('counts votes by people who can push, asking about each person once', async () => {
    const reactions = { '+1': 2, '-1': 1 };
    const t = run([comment(1, { reactions }), comment(2, { reactions })], [{ login: 'dev', up: true }, { login: 'stranger', up: true }, { login: 'amy', up: false }]);
    await t.done;
    expect(t.saved).toMatchObject([{ up: 1, down: 1 }, { up: 1, down: 1 }]);
    expect(t.github.canWrite).toHaveBeenCalledTimes(3);
  });
  it('stops looking people up on a crowded comment', async () => {
    const t = run([comment(1, { reactions: { '+1': 100, '-1': 0 } })], Array.from({ length: 100 }, (_, i) => ({ login: 'u' + i, up: true })));
    await t.done;
    expect(t.saved[0].up).toBe(30);
    expect(t.github.canWrite).toHaveBeenCalledTimes(30);
  });
});
