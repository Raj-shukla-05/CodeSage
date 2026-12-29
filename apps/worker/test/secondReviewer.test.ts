import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import type { AiCall, PrFinding, ResolvedModel, Verdicts } from '@codesage/ai';
import type { ReviewDraft } from '@codesage/github';
import { processPullRequest, type PrDeps } from '../src/pr/processPullRequest';
import { createSecondReviewer, type SecondReviewer } from '../src/pr/secondReviewer';

const patch = ['@@ -1,2 +1,4 @@', ' const a = 1;', '+const limit = min(100, size);', '+const skip = page * size;', ' const b = 2;'].join('\n');
const at = (line: number, title: string, over: Partial<PrFinding> = {}): PrFinding => ({
  path: 'a.js', line, severity: 'high', category: 'bug', title, explanation: 'E', evidence: line === 2 ? 'const limit = min(100, size);' : 'const skip = page * size;', ...over,
});
const answer = (findings: PrFinding[], model = 'gpt-oss') => ({ object: { summary: 's', findings }, provider: 'gemini' as const, model, inputTokens: 1, outputTokens: 1, durationMs: 1 });
const call = (provider: AiCall['provider']) => ({ provider, model: 'm', outcome: 'ok', costUsd: 0.001 }) as AiCall;
const real: Verdicts[number] = { id: 0, reasoning: '', trigger: 'normal_use', promise: 'p', verdict: 'real', severity: 'medium' };
const job = { installationId: 7, repositoryId: 9, repoFullName: 'acme/app', number: 1, headSha: 'abc1234def', baseSha: 'b', title: 't', authorLogin: 'dev', action: 'opened', deliveryId: 'd' };

/** Runs the real job: Gemini finds the skip bug, the second reviewer the limit bug. */
async function run(repo: { private?: boolean; reviewMode?: string; secondReviewer?: boolean } = {}, over: Partial<SecondReviewer> = {}, deps: Partial<PrDeps> = {}, gh: Partial<PrDeps['github']> = {}) {
  let saved: Record<string, unknown> = {};
  const calls: string[] = [];
  const review = vi.fn<SecondReviewer['review']>(async (_i, o) => {
    await o.onCall(call('groq'));
    return answer([at(2, 'Limit is a minimum')]);
  });
  const judge = vi.fn<SecondReviewer['judge']>(async (_i, _m, _r, onCall) => {
    await onCall(call('gemini'));
    return [real];
  });
  const createReview = vi.fn(async () => ({ html_url: 'https://github.com/x' }));
  const isPrivate = vi.fn(async () => false);
  const result = await processPullRequest('id', job, { number: 1, max: 1, nextDelayMs: 0 }, {
    loadInstallation: async () => ({ organizationId: 'o', installedById: null, suspended: false }),
    loadRepository: async () => ({ private: false, reviewMode: 'preview', secondReviewer: true, ...repo }),
    loadPreferences: async () => null,
    upsertReview: async () => ({ id: 'r1', status: 'queued' }),
    updateReview: async (_id, data) => void (saved = { ...saved, ...data }),
    lastPostedSha: async () => null,
    github: {
      isPrivate,
      repoFile: async () => null,
      repoArchive: async () => new Uint8Array(),
      pullRequestHead: async () => job.headSha,
      changesSince: async () => null,
      mergeBase: async () => 'base',
      fileAt: async () => null,
      pullRequestFiles: async () => [{ filename: 'a.js', status: 'modified', additions: 2, deletions: 0, changes: 2, patch }],
      ownReviewComments: async () => [],
      createReview,
      createCheckRun: async () => 1,
      completeCheckRun: async () => undefined,
      ...gh,
    },
    runReview: async (_i, o) => {
      await o.onCall(call('gemini'));
      return answer([at(3, 'First page skipped')], 'gemini-x');
    },
    secondReviewer: { mainProvider: 'gemini', review, judge, ...over },
    findAdvisories: async (p) => p.map(() => []),
    lint: async (files) => files.map(() => []),
    analyse: async () => [],
    saveCall: async (c) => calls.push(c.provider),
    notify: async () => undefined,
    log: pino({ level: 'silent' }),
    ...deps,
  });
  return { result, review, judge, isPrivate, calls, createReview, notes: saved.notes as string[], issues: saved.detectedIssues as { severity: string; description: string }[], draft: saved.githubDraft as ReviewDraft | undefined };
}

const lastNote = (r: { notes: string[] }) => r.notes.at(-1);

describe('second reviewer in the pull request job', () => {
  it('adds what the main model approves to the preview, with its severity, and saves every call', async () => {
    const r = await run();
    expect(r.issues.map((i) => [i.severity, i.description])).toEqual([['high', 'a.js:3 First page skipped. E'], ['medium', 'a.js:2 Limit is a minimum. E']]);
    expect(r.draft?.comments).toHaveLength(2);
    expect(r.createReview).not.toHaveBeenCalled();
    expect(r.calls).toEqual(['gemini', 'groq', 'gemini']);
    expect(lastNote(r)).toBe('Second reviewer (gpt-oss): added 1 issue');
    expect(r.draft?.body).toContain('Second reviewer (gpt-oss): added 1 issue');
  });

  it('judges only new findings that pass our filter, and asks nothing when there are none', async () => {
    const repeat = at(3, 'First page skipped');
    const r = await run({}, { review: async () => answer([repeat, at(2, 'Made up', { evidence: 'nope()' })]) });
    expect(r.judge).not.toHaveBeenCalled();
    expect(r.issues).toHaveLength(1);
    expect(lastNote(r)).toBe('Second reviewer (gpt-oss): nothing to add');
  });

  it('adds nothing the main model rejects', async () => {
    const r = await run({}, { judge: async () => [{ ...real, verdict: 'not_real' }] });
    expect(r.issues).toHaveLength(1);
    expect(lastNote(r)).toBe('Second reviewer (gpt-oss): nothing to add');
  });

  it('is off unless the repository switched it on, and then leaves no note', async () => {
    const r = await run({ secondReviewer: false });
    expect(r.review).not.toHaveBeenCalled();
    expect(r.notes.join()).not.toContain('Second reviewer');
  });

  it.each([
    ['a private repository', () => run({ private: true }), 'this repository is private'],
    ['a repository that became private since we last looked', () => run({}, {}, {}, { isPrivate: async () => true }), 'this repository is private'],
    ['a failed look at GitHub', () => run({}, {}, {}, { isPrivate: async () => Promise.reject(new Error('502')) }), 'could not check whether this repository is public'],
    ['a repository that posts automatically', () => run({ reviewMode: 'auto' }), 'reviews are posted automatically here'],
    ['a server without a second model', () => run({}, {}, { secondReviewer: null }), 'it is not set up on this server'],
    ['a review done by a backup model', () => run({}, { mainProvider: 'anthropic' }), 'a backup model did the main review'],
  ])('sends nothing to the second model for %s', async (_what, go, why) => {
    const r = await go();
    expect(r.result).toBe('done');
    expect(r.review).not.toHaveBeenCalled();
    expect(r.issues).toHaveLength(1);
    expect(lastNote(r)).toBe(`Second reviewer not used: ${why}`);
  });

  it.each([
    ['the second model fails', { review: async () => Promise.reject(new Error('429')) }, 'it was unavailable, over its limit, or the pull request was too large for it'],
    ['the check fails', { judge: async () => Promise.reject(new Error('503')) }, 'its findings could not be checked'],
  ])('keeps the normal review when %s', async (_what, over, why) => {
    const r = await run({}, over);
    expect(r.result).toBe('done');
    expect(r.issues).toHaveLength(1);
    expect(lastNote(r)).toBe(`Second reviewer not used: ${why}`);
  });
});

describe('createSecondReviewer', () => {
  it('needs two providers', () => {
    const m = (provider: string) => ({ provider }) as ResolvedModel;
    expect(createSecondReviewer(m('gemini'), m('groq'))?.mainProvider).toBe('gemini');
    expect([createSecondReviewer(m('groq'), m('groq')), createSecondReviewer(undefined, m('groq')), createSecondReviewer(m('gemini'), null)]).toEqual([null, null, null]);
  });
});
