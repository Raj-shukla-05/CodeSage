import { describe, expect, it, vi } from 'vitest';
import type { RepoQuestion, RepoReply } from '@codesage/ai';
import { answerFromCode, bestParts, type AnswerDeps } from '../src/search/answer';
import { checkAnswer } from '../src/search/citations';
import type { Hit } from '../src/search/store';

const hit = (id: string, text = 'code'): Hit => ({ id, path: `${id}.ts`, startLine: 10, endLine: 20, name: id, text });
const reply = (r: Partial<RepoReply>): RepoReply => ({ needed: '', action: 'answer', answer: '', sources: [], searches: [], names: [], files: [], ...r });
const good = reply({ answer: 'Here [1].', sources: [{ piece: 1, from: 11, to: 12 }] });

describe('checkAnswer', () => {
  const pieces = [hit('a'), hit('b')];
  const src = (piece: number, from = 10, to = 11) => ({ piece, from, to });

  it('numbers the sources in the order of the text', () => {
    expect(checkAnswer({ answer: 'First [2], then [1] and [2, 1].', sources: [src(1), src(2, 15, 99)] }, pieces)).toEqual({
      answer: 'First [1], then [2] and [1] [2].',
      sources: [{ path: 'b.ts', startLine: 15, endLine: 20 }, { path: 'a.ts', startLine: 10, endLine: 11 }],
    });
  });
  it('removes references to pieces and lines that were never shown', () => {
    const checked = checkAnswer({ answer: 'True [1]. Made up [7]. Wrong lines [2].', sources: [src(1), src(7), src(2, 300, 310)] }, pieces);
    expect(checked).toEqual({ answer: 'True [1]. Made up. Wrong lines.', sources: [{ path: 'a.ts', startLine: 10, endLine: 11 }] });
  });
  it('leaves code alone', () => {
    expect(checkAnswer({ answer: 'Uses `list[2]` [1].\n```\nx[1]\n```', sources: [src(1)] }, pieces)!.answer).toBe('Uses `list[2]` [1].\n```\nx[1]\n```');
  });
  it('refuses an answer without any real source', () => {
    expect(checkAnswer({ answer: 'Trust me.', sources: [src(1)] }, pieces)).toBeNull();
    expect(checkAnswer({ answer: 'Trust me [4].', sources: [src(4)] }, pieces)).toBeNull();
  });
});

describe('answerFromCode', () => {
  function setup(replies: RepoReply[]) {
    const asked: RepoQuestion[] = [];
    const store = {
      byWords: vi.fn(async (_id: number, q: string) => (q.startsWith('Where') ? [hit('1')] : [hit('1'), hit('2')])),
      byMeaning: vi.fn(async () => []),
      byName: vi.fn(async () => [hit('3')]),
      ofFile: vi.fn(async () => [hit('4')]),
    };
    const deps: AnswerDeps = {
      store,
      embedder: { question: async () => [1] },
      onError: vi.fn(),
      ask: async (q) => {
        asked.push(q);
        return { object: replies[Math.min(asked.length, replies.length) - 1]! } as never;
      },
    };
    return { store, asked, run: (q = 'Where is it?') => answerFromCode(7, q, deps) };
  }
  const look = reply({ action: 'look', searches: ['other words'], names: ['getIt'], files: ['d.ts'] });

  it('answers straight away when the first search was enough', async () => {
    const t = setup([good]);
    expect(await t.run()).toEqual({ found: { answer: 'Here [1].', sources: [{ path: '1.ts', startLine: 11, endLine: 12 }] }, asked: 1, looked: [] });
  });
  it('looks for what the AI asks, only in this repository, and keeps the numbers of the pieces', async () => {
    const t = setup([look, reply({ answer: 'There [4].', sources: [{ piece: 4, from: 10, to: 10 }] })]);
    const result = await t.run();
    expect(t.asked[1]!.pieces.map((p) => p.path)).toEqual(['1.ts', '4.ts', '3.ts', '2.ts']);
    expect(t.asked[1]!.looked).toEqual(['d.ts', 'getIt', 'other words']);
    expect(result.found!.sources[0]!.path).toBe('2.ts');
    for (const f of [t.store.byWords, t.store.byName, t.store.ofFile, t.store.byMeaning]) expect((f.mock.calls as unknown[][]).every((c) => c[0] === 7)).toBe(true);
  });
  it('stops looking after two times', async () => {
    const t = setup([look]);
    expect(await t.run()).toMatchObject({ found: null, asked: 3 });
    expect(t.asked.map((q) => q.mayLook)).toEqual([true, true, false]);
  });
  it('looks for what the AI says it needs before it takes a "not found"', async () => {
    const t = setup([reply({ action: 'not_found', needed: 'code that does it' }), good]);
    expect(await t.run()).toMatchObject({ asked: 2, looked: ['code that does it'], found: { answer: 'Here [1].' } });
    expect(t.store.byWords).toHaveBeenLastCalledWith(7, 'code that does it', 40);
  });
  it('does not ask again when looking brought nothing new', async () => {
    const t = setup([reply({ action: 'not_found', needed: 'code that does it' })]);
    // The second look finds the same pieces as the first.
    expect(await t.run()).toMatchObject({ found: null, asked: 2 });
    expect(await setup([reply({ action: 'not_found', needed: 'Where else' })]).run()).toMatchObject({ found: null, asked: 1 });
  });
  it('gives one more chance to an answer without sources, never two', async () => {
    const bad = reply({ answer: 'No source.' });
    expect(await setup([bad, good]).run()).toMatchObject({ asked: 2, found: { answer: 'Here [1].' } });
    expect(await setup([bad]).run()).toMatchObject({ asked: 2, found: null });
    expect(await setup([look, look, bad]).run()).toMatchObject({ asked: 4, found: null });
    expect(await setup([bad, look]).run()).toMatchObject({ asked: 2, found: null });
  });
  it('hides a secret in the question', async () => {
    const t = setup([good]);
    const key = ['ghp', '_', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('');
    await t.run(`Where is ${key} used?`);
    expect(JSON.stringify([t.asked, t.store.byWords.mock.calls])).not.toContain(key);
  });
  it('never sends steps to LangSmith', () => {
    expect(['LANGSMITH_TRACING', 'LANGSMITH_TRACING_V2', 'LANGCHAIN_TRACING', 'LANGCHAIN_TRACING_V2'].map((n) => process.env[n])).toEqual(Array(4).fill('false'));
  });
  it('picks the parts of a long file that fit the question', () => {
    const parts = ['nothing', 'sendInvoice to customer', 'nothing', 'invoice'].map((text, i) => ({ ...hit(String(i), text), startLine: i }));
    expect(bestParts(parts, 'Who sends the invoice to a customer?', 2).map((p) => p.id)).toEqual(['1', '3']);
  });
});
