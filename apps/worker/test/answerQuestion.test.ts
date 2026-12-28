import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import { answerQuestion, type AnswerDeps } from '../src/pr/answerQuestion';

const job = { installationId: 7, repositoryId: 9, repoFullName: 'acme/app', number: 1, prTitle: 'Add getUser', commentId: 20, commentUrl: 'https://github.com/acme/app/pull/1#c20', createdAt: '2026-12-27T00:00:00Z', threadId: 10 as number | null, question: 'why?', authorLogin: 'dev' };
const first = { number: 1, max: 3, nextDelayMs: 0 };
const bot = { login: 'codesage[bot]' };
const at = { path: 'src/a.ts', line: 1, created_at: '2026-12-26T00:00:00Z' };
const file = (filename: string) => ({ filename, status: 'modified' as const, additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1 @@\n+x' });

function deps(over: Partial<AnswerDeps> = {}, gh: Partial<AnswerDeps['github']> = {}) {
  const posted: { threadId: number | null; body: string }[] = [];
  const answer = vi.fn(async () => ({ object: { answer: 'Because @bob said so.' }, provider: 'gemini' as const, model: 'm', inputTokens: 1, outputTokens: 1, durationMs: 1 }));
  const d: AnswerDeps = {
    loadInstallation: async () => ({ organizationId: 'org1', suspended: false }),
    loadRepository: async () => ({ private: true, repliesEnabled: true }),
    takeQuota: async () => 'ok',
    github: {
      botLogin: bot.login,
      isPrivate: async () => false,
      canWrite: async () => true,
      repoFile: async () => null,
      pullRequestFiles: async () => [file('src/a.ts'), file('src/b.ts')],
      reviewComments: async () => [
        { id: 10, ...at, user: bot, body: '**High · Bug: Oops**<!-- codesage:fp=aaaaaaaaaaaa -->' },
        { id: 11, ...at, user: bot, body: 'another thread' },
        { id: 20, ...at, user: { login: 'dev' }, in_reply_to_id: 10, body: '/codesage why?' },
      ],
      ownConversation: async () => [],
      postReply: async (_i, _r, _n, threadId, body) => void posted.push({ threadId, body }),
      ...gh,
    },
    answer,
    saveCall: async () => {},
    log: pino({ level: 'silent' }),
    ...over,
  };
  return { d, posted, answer };
}

describe('answerQuestion', () => {
  it('answers in the thread, with only that file and that thread as context', async () => {
    const t = deps();
    await expect(answerQuestion(job, first, t.d)).resolves.toBe('answered');
    expect(t.answer).toHaveBeenCalledWith(
      { prTitle: 'Add getUser', question: 'why?', files: [{ path: 'src/a.ts', numberedPatch: expect.stringContaining('1 + x') }], thread: [{ author: 'CodeSage (you)', body: '**High · Bug: Oops**' }] },
      expect.objectContaining({ privateCode: true }),
    );
    expect(t.posted).toEqual([{ threadId: 10, body: 'Because @\u200bbob said so.\n\n<!-- codesage:reply=20 -->' }]);
  });

  it.each<[string, () => Promise<boolean>, boolean]>([
    ['public', async () => false, false],
    ['private since we last looked', async () => true, true],
    ['unknown because GitHub fails', async () => Promise.reject(new Error('502')), true],
  ])('keeps code from free models unless the repository is public: %s', async (_what, isPrivate, privateCode) => {
    const t = deps({ loadRepository: async () => ({ private: false, repliesEnabled: true }) }, { isPrivate });
    await expect(answerQuestion(job, first, t.d)).resolves.toBe('answered');
    expect(t.answer).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ privateCode }));
  });

  it('answers in the main conversation with the whole diff and a link to the question', async () => {
    const t = deps();
    await answerQuestion({ ...job, threadId: null }, first, t.d);
    expect(t.answer).toHaveBeenCalledWith(expect.objectContaining({ thread: [], files: [expect.anything(), expect.anything()] }), expect.anything());
    expect(t.posted[0]).toMatchObject({ threadId: null, body: expect.stringContaining('[this question](https://github.com/acme/app/pull/1#c20)') });
  });

  it('never shows the AI a secret, wherever it was written', async () => {
    const secret = `ghp_${'aZ3kQ9mB7x'.repeat(4)}`;
    const t = deps({}, {
      pullRequestFiles: async () => [{ ...file('src/a.ts'), patch: `@@ -1 +1 @@\n-old = "${secret}"\n+x` }],
      reviewComments: async () => [{ id: 10, ...at, user: { login: 'dev' }, body: `I pushed ${secret}` }],
    });
    await expect(answerQuestion({ ...job, prTitle: `Use ${secret}`, question: `is ${secret} safe?` }, first, t.d)).resolves.toBe('answered');
    expect(JSON.stringify(t.answer.mock.calls)).not.toContain(secret);
    expect(JSON.stringify(t.answer.mock.calls).match(/\[secret hidden\]/g)).toHaveLength(4);
  });

  it('stays silent, without using the AI or the quota, when it should not answer', async () => {
    const takeQuota = vi.fn(async () => 'ok' as const);
    const cases = [
      deps({ takeQuota, loadRepository: async () => ({ private: true, repliesEnabled: false }) }),
      deps({ takeQuota, loadInstallation: async () => ({ organizationId: 'o', suspended: true }) }),
      deps({ takeQuota }, { canWrite: async () => false }),
      deps({ takeQuota }, { reviewComments: async () => [{ id: 30, ...at, user: bot, in_reply_to_id: 10, body: 'done <!-- codesage:reply=20 -->' }] }),
    ];
    for (const t of cases) {
      await expect(answerQuestion(job, first, t.d)).resolves.toBe('skipped');
      expect(t.answer).not.toHaveBeenCalled();
      expect(t.posted).toEqual([]);
    }
    expect(takeQuota).not.toHaveBeenCalled();
  });

  it('is not stopped by someone else writing our marker', async () => {
    const t = deps({}, { reviewComments: async () => [{ id: 30, ...at, user: { login: 'eve' }, in_reply_to_id: 10, body: '<!-- codesage:reply=20 -->' }] });
    await expect(answerQuestion(job, first, t.d)).resolves.toBe('answered');
  });

  it('says once that the daily limit is reached', async () => {
    const notice = deps({ takeQuota: async () => 'notice' });
    await answerQuestion(job, first, notice.d);
    expect(notice.posted[0].body).toContain('limit of answers');
    const silent = deps({ takeQuota: async () => 'silent' });
    await answerQuestion(job, first, silent.d);
    expect(silent.posted).toEqual([]);
    for (const t of [notice, silent]) expect(t.answer).not.toHaveBeenCalled();
  });

  it('leaves out files the repository ignores', async () => {
    const t = deps({}, { repoFile: async () => 'ignore: ["src/b.ts"]' });
    await answerQuestion({ ...job, threadId: null }, first, t.d);
    expect(t.answer).toHaveBeenCalledWith(expect.objectContaining({ files: [expect.objectContaining({ path: 'src/a.ts' })] }), expect.anything());
  });

  it('retries a failure and apologises on the last attempt', async () => {
    const answer = async () => Promise.reject(new Error('503'));
    const t = deps({ answer });
    await expect(answerQuestion(job, first, t.d)).rejects.toThrow('503');
    expect(t.posted).toEqual([]);
    await expect(answerQuestion(job, { ...first, number: 3 }, t.d)).resolves.toBe('skipped');
    expect(t.posted[0].body).toContain('couldn’t answer');
  });
});
