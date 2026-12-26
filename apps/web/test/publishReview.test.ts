import { describe, expect, it, vi } from 'vitest';
import { GithubError, reviewMarker, type PostedComment, type ReviewDraft } from '@codesage/github';
import { publishReview, type PublishDeps } from '../src/lib/publishReview';

const comment = (fp: string) => ({ path: 'a.ts', line: 2, side: 'RIGHT' as const, body: `Bug <!-- codesage:fp=${fp} -->` });
const draft: ReviewDraft = {
  repositoryId: 9,
  headSha: 'abc',
  body: `Summary ${reviewMarker('r1')}`,
  fallbackBody: 'Summary with issues',
  comments: [comment('aaaaaaaaaaaa'), comment('bbbbbbbbbbbb')],
  check: { conclusion: 'neutral', title: '2 issues found', summary: 's', detailsUrl: 'http://x/review/r1' },
};
const review = { id: 'r1', organizationId: 'org1', prNumber: 1, publishState: 'preview', githubUrl: null, githubDraft: draft };

function setup(gh: Partial<PublishDeps['github']> = {}, over: Partial<PublishDeps> = {}) {
  let state = 'preview';
  const github = {
    pullRequestHead: vi.fn(async () => 'abc'),
    ownReviews: vi.fn(async () => [] as { body: string; html_url: string }[]),
    ownReviewComments: vi.fn(async () => [] as PostedComment[]),
    createReview: vi.fn(async () => ({ id: 1, html_url: 'https://gh/new' })),
    createCheckRun: vi.fn(async () => 5),
    completeCheckRun: vi.fn(async () => {}),
    ...gh,
  };
  const deps: PublishDeps = {
    loadTarget: async () => ({ installationId: 7, repo: 'acme/app', suspended: false }),
    claim: async () => (state === 'preview' ? ((state = 'publishing'), true) : false),
    release: async () => void (state = 'preview'),
    markPublished: async () => void (state = 'published'),
    github,
    log: { info: () => {}, warn: () => {}, error: () => {} },
    ...over,
  };
  return { deps, github, state: () => state };
}
const run = (deps: PublishDeps, allowOutdated = false, r: Parameters<typeof publishReview>[0] = review) => publishReview(r, { allowOutdated }, deps);

describe('publishReview', () => {
  it('posts exactly the saved review and completes the check', async () => {
    const t = setup();
    expect(await run(t.deps)).toEqual({ ok: true, githubUrl: 'https://gh/new' });
    expect(t.github.createReview).toHaveBeenCalledWith(7, 'acme/app', 1, { commit_id: 'abc', body: draft.body, comments: draft.comments });
    expect(t.github.completeCheckRun).toHaveBeenCalledWith(7, 'acme/app', 5, draft.check);
    expect(t.state()).toBe('published');
  });

  it('posts once when clicked twice', async () => {
    const t = setup();
    const results = await Promise.all([run(t.deps), run(t.deps)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(t.github.createReview).toHaveBeenCalledTimes(1);
  });

  it('goes back to preview when GitHub fails, and can be retried', async () => {
    const t = setup({ createReview: vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({ id: 1, html_url: 'https://gh/2' }) });
    expect(await run(t.deps)).toMatchObject({ ok: false, status: 502 });
    expect(t.state()).toBe('preview');
    expect(await run(t.deps)).toEqual({ ok: true, githubUrl: 'https://gh/2' });
  });

  it('finds a review that reached GitHub although the answer was lost', async () => {
    const t = setup({ ownReviews: vi.fn(async () => [{ body: draft.body, html_url: 'https://gh/earlier' }]) });
    expect(await run(t.deps)).toEqual({ ok: true, githubUrl: 'https://gh/earlier' });
    expect(t.github.createReview).not.toHaveBeenCalled();
  });

  it('asks before publishing on a PR with newer commits', async () => {
    const t = setup({ pullRequestHead: vi.fn(async () => 'newer') });
    expect(await run(t.deps)).toMatchObject({ ok: false, status: 409, code: 'outdated' });
    expect(t.state()).toBe('preview');
    expect(await run(t.deps, true)).toMatchObject({ ok: true });
  });

  it('leaves out comments that are already on the PR', async () => {
    const t = setup({ ownReviewComments: vi.fn(async () => [comment('aaaaaaaaaaaa')]) });
    await run(t.deps);
    expect(t.github.createReview).toHaveBeenCalledWith(7, 'acme/app', 1, expect.objectContaining({ comments: [comment('bbbbbbbbbbbb')] }));
  });

  it('posts nothing when the earlier comments cannot be read', async () => {
    const t = setup({ ownReviewComments: vi.fn(async () => Promise.reject(new Error('fetch failed'))) });
    expect(await run(t.deps)).toMatchObject({ ok: false, status: 502 });
    expect(t.github.createReview).not.toHaveBeenCalled();
    expect(t.state()).toBe('preview');
  });

  it('falls back to a summary when GitHub rejects a comment position', async () => {
    const createReview = vi.fn().mockRejectedValueOnce(new GithubError('no', 422)).mockResolvedValueOnce({ id: 1, html_url: 'u' });
    expect(await run(setup({ createReview }).deps)).toMatchObject({ ok: true });
    expect(createReview.mock.calls[1][3]).toMatchObject({ body: 'Summary with issues', comments: [] });
  });

  it('still succeeds when the check cannot be added', async () => {
    const t = setup({ createCheckRun: vi.fn(async () => Promise.reject(new Error('no permission'))) });
    expect(await run(t.deps)).toMatchObject({ ok: true });
  });

  it('posts nothing for disconnected or suspended repositories, or reviews that are not previews', async () => {
    const t = setup();
    expect(await run({ ...t.deps, loadTarget: async () => null })).toMatchObject({ status: 409 });
    expect(await run({ ...t.deps, loadTarget: async () => ({ installationId: 7, repo: 'a/b', suspended: true }) })).toMatchObject({ status: 409 });
    expect(await run(t.deps, false, { ...review, publishState: null })).toMatchObject({ status: 409 });
    expect(await run(t.deps, false, { ...review, publishState: 'published', githubUrl: 'https://gh/old' })).toEqual({ ok: true, githubUrl: 'https://gh/old' });
    expect(t.github.createReview).not.toHaveBeenCalled();
  });
});
