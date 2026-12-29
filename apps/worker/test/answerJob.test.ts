import { describe, expect, it, vi } from 'vitest';
import type { AiCall } from '@codesage/ai';
import { answerRepoQuestion, type QuestionDeps, type QuestionRow, type QuestionUpdate } from '../src/search/answerJob';

const found = { answer: 'Here [1].', sources: [{ path: 'a.ts', startLine: 1, endLine: 2 }] };
const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as QuestionDeps['log'];

function setup(change: Partial<QuestionDeps> = {}, row: Partial<QuestionRow> = {}) {
  const updates: QuestionUpdate[] = [];
  const deps = {
    load: async () => ({ status: 'queued', question: 'Where is it?', organizationId: 'org', repositoryId: 7, repository: { fullName: 'acme/api', installationId: 1, organizationId: 'org', suspended: false }, ...row }),
    update: async (_id: string, data: QuestionUpdate) => updates.push(data),
    isPrivate: vi.fn(async () => false),
    store: { current: vi.fn(async () => ({ commit: 'abc', model: 'm' })), remove: vi.fn(async () => {}) },
    answer: vi.fn(async (_id, _q, opts) => {
      await opts.onStep?.('reading');
      await opts.onCall?.({ provider: 'gemini' } as AiCall);
      return { found, asked: 1, looked: [] };
    }),
    saveCall: vi.fn(async () => {}),
    log,
    ...change,
  } satisfies QuestionDeps;
  return { deps, updates, run: (number = 1) => answerRepoQuestion('q1', { number, max: 2 }, deps) };
}

describe('answerRepoQuestion', () => {
  it('saves progress, the cost and the answer with the version it is about', async () => {
    const t = setup();
    expect(await t.run()).toBe('done');
    expect(t.updates[0]).toEqual({ status: 'running', step: 'searching' });
    expect(t.updates[1]).toEqual({ step: 'reading' });
    expect(t.updates[2]).toMatchObject({ status: 'done', step: null, commit: 'abc', ...found });
    expect(t.deps.saveCall).toHaveBeenCalledWith({ provider: 'gemini' }, 'org');
  });
  it('saves "not found" as done without an answer', async () => {
    const t = setup({ answer: async () => ({ found: null, asked: 3, looked: ['x'] }) });
    expect(await t.run()).toBe('done');
    expect(t.updates.at(-1)).not.toHaveProperty('answer');
  });
  it('asks no AI about a repository that turned private, and deletes its index', async () => {
    const t = setup({ isPrivate: async () => true });
    expect(await t.run()).toBe('failed');
    expect(t.deps.store.remove).toHaveBeenCalledWith(7);
    expect(t.deps.answer).not.toHaveBeenCalled();
    expect(t.updates.at(-1)!.error).toMatch(/private now/);
  });
  it('asks no AI when GitHub does not say whether it is public', async () => {
    const t = setup({ isPrivate: async () => { throw new Error('GitHub is down'); } });
    await expect(t.run()).rejects.toThrow();
    expect(await t.run(2)).toBe('failed');
    expect(t.deps.answer).not.toHaveBeenCalled();
    expect(t.deps.store.remove).not.toHaveBeenCalled();
  });
  it('answers nothing about a repository of another workspace, a suspended one or one without an index', async () => {
    const repository = { fullName: 'acme/api', installationId: 1, organizationId: 'org', suspended: false };
    for (const t of [
      setup({}, { repository: { ...repository, organizationId: 'other' } }),
      setup({}, { repository: { ...repository, suspended: true } }),
      setup({ store: { current: async () => null, remove: async () => {} } }),
    ]) {
      expect(await t.run()).toBe('failed');
      expect(t.deps.answer).not.toHaveBeenCalled();
    }
  });
  it('tries again when the index was replaced meanwhile', async () => {
    const current = vi.fn().mockResolvedValueOnce({ commit: 'abc', model: 'm' }).mockResolvedValue({ commit: 'def', model: 'm' });
    const t = setup({ store: { current, remove: async () => {} } });
    await expect(t.run()).rejects.toThrow(/changed/);
    expect(await t.run(2)).toBe('done');
    expect(t.updates.at(-1)!.commit).toBe('def');
  });
  it('gives up after the last try without showing the technical reason', async () => {
    const t = setup({ answer: async () => { throw new Error('429 from provider xyz'); } });
    await expect(t.run()).rejects.toThrow();
    expect(t.updates.some((u) => u.status === 'failed')).toBe(false);
    expect(await t.run(2)).toBe('failed');
    expect(t.updates.at(-1)!.error).not.toMatch(/429/);
  });
  it('does not answer twice', async () => {
    const t = setup({}, { status: 'done' });
    expect(await t.run()).toBe('skipped');
    expect(t.updates).toEqual([]);
  });
});
