import { describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import { isAlreadyReported, parsePatch, GithubError, type GithubPrFile } from '@codesage/github';
import type { PrFinding } from '@codesage/ai';
import { applyQualityGate, checkFindings } from '../src/pr/gate';
import { selectFiles } from '../src/pr/files';
import { commentBody, reviewNotes, summaryBody, toReviewComment } from '../src/pr/format';
import { sinceLastReview } from '../src/pr/incremental';
import { processPullRequest, type PrDeps } from '../src/pr/processPullRequest';

const patch = [
  '@@ -1,3 +1,5 @@',
  ' function getUser(users, id) {',
  '-  return users.find(u => u.id === id);',
  '+  const user = users.find(u => u.id = id);',
  '+  return user.name;',
  ' }',
  '@@ -10,2 +12,3 @@',
  ' const x = 1;',
  '+const y = 2;',
  ' const z = 3;',
].join('\n');
const patches = new Map([['src/user.js', parsePatch(patch)]]);

const finding = (over: Partial<PrFinding> = {}): PrFinding => ({
  path: 'src/user.js',
  line: 2,
  severity: 'high',
  category: 'bug',
  title: 'Assignment instead of comparison',
  explanation: 'u.id = id assigns, so the first user always matches.',
  evidence: 'const user = users.find(u => u.id = id);',
  suggestion: '  const user = users.find(u => u.id === id);',
  ...over,
});

describe('quality gate', () => {
  it('keeps a finding whose evidence matches an added line', () => {
    const { kept, rejected } = applyQualityGate([finding()], patches);
    expect(rejected).toEqual([]);
    expect(kept[0]).toMatchObject({ line: 2, endLine: 2, suggestion: '  const user = users.find(u => u.id === id);' });
  });

  it('moves a finding whose line number is off by one to where its evidence is', () => {
    const { kept } = applyQualityGate([finding({ line: 3 })], patches);
    expect(kept[0].line).toBe(2);
  });

  it('accepts evidence copied with the "+" of the diff, but not made-up code behind one', () => {
    const { kept, rejected } = applyQualityGate(
      [finding({ evidence: '+   const user = users.find(u => u.id = id);\n+   return user.name;', endLine: 3 }), finding({ evidence: '+ eval(userInput)' })],
      patches,
    );
    expect(kept).toMatchObject([{ line: 2, endLine: 3 }]);
    expect(kept[0].evidence).not.toContain('+');
    expect(rejected.map((r) => r.reason)).toEqual(['evidence_mismatch']);
  });

  it('rejects made-up evidence, unknown files, lines outside the diff and context-only lines', () => {
    const { kept, rejected } = applyQualityGate(
      [
        finding({ evidence: 'eval(userInput)' }),
        finding({ path: 'other.js' }),
        finding({ line: 40, evidence: 'something far away' }),
        finding({ line: 1, evidence: 'function getUser(users, id) {' }),
        finding({ evidence: '   ' }),
      ],
      patches,
    );
    expect(kept).toEqual([]);
    expect(rejected.map((r) => r.reason)).toEqual(['evidence_mismatch', 'unknown_file', 'evidence_mismatch', 'context_only', 'no_evidence']);
  });

  it('rejects a range that crosses two hunks', () => {
    const { rejected } = applyQualityGate([finding({ line: 3, endLine: 13, evidence: 'return user.name;' })], patches);
    expect(rejected[0].reason).toBe('not_in_diff');
  });

  it('drops duplicates and findings already posted on an earlier push', () => {
    const f = finding();
    const { kept, rejected } = applyQualityGate([f, { ...f }], patches);
    expect(kept).toHaveLength(1);
    expect(rejected[0].reason).toBe('duplicate');
    const again = applyQualityGate([f], patches, { isReported: () => true });
    expect(again.kept).toEqual([]);
    expect(again.rejected[0].reason).toBe('already_posted');
  });

  it('drops a suggestion that changes nothing, keeps the comment', () => {
    const { kept } = applyQualityGate([finding({ suggestion: '```js\nconst user = users.find(u => u.id = id);\n```' })], patches);
    expect(kept[0].suggestion).toBeUndefined();
  });

  // From the first live review: multi-line fixes anchored to a single line.
  describe('one-click safety', () => {
    const py = new Map([
      [
        'h.py',
        parsePatch(
          [
            '@@ -0,0 +1,6 @@',
            '+def find(conn, email):',
            "+    query = f\"SELECT 1 WHERE email = '{email}'\"",
            '+    return conn.execute(query).fetchall()',
            '+def rate(results):',
            '+    valid = sum(results)',
            '+    return valid / len(results)',
          ].join('\n'),
        ),
      ],
    ]);
    const gate = (over: Partial<PrFinding>) => applyQualityGate([finding({ path: 'h.py', ...over })], py).kept[0];
    const query = "query = f\"SELECT 1 WHERE email = '{email}'\"";
    const sqlFix = '    query = "SELECT 1 WHERE email = ?"\n    return conn.execute(query, (email,)).fetchall()';

    it('shows a fix that rewrites the next line as plain code', () => {
      const f = gate({ line: 2, evidence: query, suggestion: sqlFix });
      expect(f.manualFix).toBe(true);
      expect(commentBody(f)).not.toContain('```suggestion');
      expect(commentBody(f)).toContain(sqlFix);
    });

    it('shows a fix that repeats the previous line as plain code', () => {
      const f = gate({ line: 6, evidence: 'return valid / len(results)', suggestion: '    if not results:\n        return 0\n    valid = sum(results)\n    return valid / len(results)' });
      expect(f.manualFix).toBe(true);
    });

    it('keeps one-click when the range covers the fix, or lines are only added', () => {
      const covered = gate({ line: 2, endLine: 3, evidence: query, suggestion: sqlFix });
      expect(covered.manualFix).toBe(false);
      expect(commentBody(covered)).toContain('```suggestion');
      const guard = gate({ line: 6, evidence: 'return valid / len(results)', suggestion: '    if not results:\n        return 0\n    return valid / len(results)' });
      expect(guard.manualFix).toBe(false);
    });
  });

  it('sorts worst first and caps the number of comments', () => {
    const findings = [
      finding({ severity: 'low', title: 'a', line: 13, evidence: 'const y = 2;' }),
      finding({ severity: 'critical', title: 'b' }),
      finding({ severity: 'medium', title: 'c', line: 3, evidence: 'return user.name;' }),
    ];
    const { kept, overCap } = applyQualityGate(findings, patches, { maxComments: 2 });
    expect(kept.map((k) => k.severity)).toEqual(['critical', 'medium']);
    expect(overCap).toBe(1);
  });
});

describe('file selection', () => {
  const f = (filename: string, over: Partial<GithubPrFile> = {}): GithubPrFile => ({ filename, status: 'modified', additions: 1, deletions: 0, changes: 1, patch: '@@ -1 +1 @@\n+x', ...over });
  it('skips lockfiles, assets, generated, deleted and diff-less files', () => {
    const { review, skipped } = selectFiles([
      f('src/a.ts'),
      f('pnpm-lock.yaml'),
      f('logo.png'),
      f('dist/app.js'),
      f('old.ts', { status: 'removed' }),
      f('big.bin.txt', { patch: undefined }),
      f('huge.ts', { patch: 'x'.repeat(50_000) }),
    ]);
    expect(review.map((r) => r.filename)).toEqual(['src/a.ts']);
    expect(skipped.map((s) => s.reason)).toEqual(['lockfile', 'binary_or_asset', 'generated', 'deleted', 'no_diff', 'too_large']);
  });
  it('gives files with new changes a place first', () => {
    const { review } = selectFiles([f('a.ts'), f('b.ts'), f('c.ts')], { maxFiles: 2, isUrgent: (p) => p === 'c.ts' });
    expect(review.map((r) => r.filename)).toEqual(['c.ts', 'a.ts']);
  });
  it('stops at the file limit', () => {
    const { review, skipped } = selectFiles([f('a.ts'), f('b.ts'), f('c.ts')], { maxFiles: 2 });
    expect(review).toHaveLength(2);
    expect(skipped[0]).toEqual({ filename: 'c.ts', reason: 'over_limit' });
  });
});

describe('sinceLastReview', () => {
  const at = (p: string | undefined): GithubPrFile => ({ filename: 'a.ts', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: p });
  it('writes line ranges, and counts a file without a patch as all new', () => {
    const s = sinceLastReview('abc', [at('@@ -1 +1,5 @@\n+a\n+b\n+c\n d\n+e')]);
    expect(s.ranges('a.ts')).toBe('1-3, 5');
    expect([s.isNew('a.ts', 2), s.isNew('a.ts', 4), s.isNew('b.ts', 2), s.hasNew('b.ts')]).toEqual([true, false, false, false]);
    const all = sinceLastReview('abc', [at(undefined)]);
    expect([all.ranges('a.ts'), all.isNew('a.ts', 99)]).toEqual(['all', true]);
  });
});

describe('formatting', () => {
  it('writes a suggestion block and a hidden fingerprint that can be read back', () => {
    const [k] = applyQualityGate([finding()], patches).kept;
    const body = commentBody(k);
    expect(body).toContain('**High · Bug: Assignment instead of comparison**');
    expect(body).toContain('```suggestion\n  const user = users.find(u => u.id === id);\n```');
    // An outdated comment (no line any more) is still recognised by its fingerprint.
    expect(isAlreadyReported(toReviewComment(k), [{ path: k.path, line: null, body }])).toBe(true);
  });
  it('uses start_line only for multi-line comments', () => {
    const [k] = applyQualityGate([finding({ endLine: 3, evidence: 'const user = users.find(u => u.id = id);\nreturn user.name;' })], patches).kept;
    expect(toReviewComment(k)).toMatchObject({ line: 3, start_line: 2, side: 'RIGHT', start_side: 'RIGHT' });
    expect(toReviewComment({ ...k, endLine: 2 }).start_line).toBeUndefined();
  });
  it('summarises counts, skipped files and filtered findings', () => {
    const [k] = applyQualityGate([finding()], patches).kept;
    const s = summaryBody({ summary: 'Adds a helper.', findings: [k], notes: reviewNotes({ reviewedFiles: 1, skipped: [{ filename: 'yarn.lock', reason: 'lockfile' }], filteredOut: 2, overCap: 0 }), alreadyPosted: 1, model: 'gemini-2.5-flash' });
    expect(s).toContain('**1 new issue found** (1 high). 1 issue already reported on an earlier commit.');
    expect(s).toContain('`yarn.lock` (lockfile)');
    expect(s).toContain('2 findings dropped by the quality check');
  });
});

// ---- the whole job, with GitHub, AI and the database faked ----

describe('checkFindings', () => {
  const patches = new Map([['src/user.js', parsePatch(patch)]]);
  const wrong = finding({ evidence: 'made up' });
  it('accepts zero findings and mostly proven ones', () => {
    expect(checkFindings([], patches).problem).toBeNull();
    expect(checkFindings([finding(), wrong], patches).problem).toBeNull();
    expect(checkFindings([finding(), finding({ title: 'b' }), wrong], patches)).toEqual({ problem: null, score: 2 });
  });
  it('is poor when nothing, or less than half of 3 or more, can be proven', () => {
    expect(checkFindings([wrong], patches).problem).toBe("1 of 1 findings don't match the code");
    expect(checkFindings([finding(), wrong, finding({ path: 'nope.js' })], patches)).toEqual({ problem: "2 of 3 findings don't match the code", score: 1 });
  });
});

const job = { installationId: 7, repositoryId: 9, repoFullName: 'acme/app', number: 1, headSha: 'abc1234def', baseSha: 'b', title: 'Add getUser', authorLogin: 'dev', action: 'opened', deliveryId: 'd' };
const first = { number: 1, max: 3, nextDelayMs: 10_000 };

function deps(over: Partial<PrDeps> = {}, gh: Partial<PrDeps['github']> = {}) {
  const updates: Record<string, unknown>[] = [];
  const notes: { type: string; userId: string }[] = [];
  const reviews: { body: string; comments: unknown[] }[] = [];
  const checks: { conclusion: string; title: string }[] = [];
  const runReview = vi.fn(async () => ({
    object: { summary: 'Adds a user lookup.', findings: [finding(), finding({ evidence: 'made up' })] },
    provider: 'gemini' as const,
    model: 'gemini-2.5-flash',
    inputTokens: 100,
    outputTokens: 50,
    durationMs: 900,
  }));
  const d: PrDeps = {
    loadInstallation: async () => ({ organizationId: 'org1', installedById: 'u1', suspended: false }),
    loadRepository: async () => ({ private: true, reviewMode: 'auto', secondReviewer: false }),
    loadPreferences: async () => null,
    upsertReview: async () => ({ id: 'r1', status: 'queued' }),
    updateReview: async (_id, data) => void updates.push(data),
    lastPostedSha: async () => null,
    github: {
      repoFile: async () => null,
      repoArchive: async () => new Uint8Array(),
      isPrivate: async () => false,
      pullRequestHead: async () => job.headSha,
      changesSince: async () => null,
      mergeBase: async () => 'base',
      fileAt: async () => '',
      pullRequestFiles: async () => [{ filename: 'src/user.js', status: 'modified', additions: 3, deletions: 1, changes: 4, patch }],
      ownReviewComments: async () => [],
      createReview: async (_i, _r, _n, review) => {
        reviews.push(review);
        return { html_url: 'https://github.com/acme/app/pull/1#review' };
      },
      createCheckRun: async () => 55,
      completeCheckRun: async (_i, _r, _id, r) => void checks.push(r),
      ...gh,
    },
    runReview,
    secondReviewer: null,
    findAdvisories: async (p) => p.map(() => []),
    lint: async (files) => files.map(() => []),
    analyse: async () => [],
    saveCall: async () => {},
    notify: async (n) => void notes.push(n),
    log: pino({ level: 'silent' }),
    appUrl: 'http://localhost:3000',
    ...over,
  };
  return { d, updates, notes, reviews, checks, runReview };
}

describe('processPullRequest', () => {
  it('shows the AI related code of a public repository, and only of a public one', async () => {
    const place = { path: 'src/page.js', start: 1, end: 1, why: 'uses getUser', code: '1   getUser()' };
    const analyse = vi.fn(async () => [place]);
    const repoArchive = vi.fn(async () => new Uint8Array());
    const open = deps({ analyse, loadRepository: async () => ({ private: false, reviewMode: 'preview', secondReviewer: false }) }, { repoArchive });
    await processPullRequest('id', job, first, open.d);
    expect(repoArchive).toHaveBeenCalledWith(7, 'acme/app', job.headSha);
    expect(open.runReview).toHaveBeenCalledWith(expect.objectContaining({ related: [place] }), expect.anything());
    expect(open.updates.at(-1)!.notes).toContain('Also read related code in `src/page.js`');
    // Our record says public, GitHub says otherwise.
    const closed = deps({ analyse, loadRepository: async () => ({ private: false, reviewMode: 'preview', secondReviewer: false }) }, { repoArchive, isPrivate: async () => true });
    await processPullRequest('id', job, first, closed.d);
    expect(repoArchive).toHaveBeenCalledTimes(1);
    expect(closed.runReview).toHaveBeenCalledWith(expect.objectContaining({ related: [] }), expect.anything());
    expect(closed.updates.at(-1)!.notes).toContain('Files outside this pull request were not read: this repository is private');
  });

  it('posts one review with the gated comments, completes the check and saves the review', async () => {
    const t = deps();
    await expect(processPullRequest('pr-9-1-abc', job, first, t.d)).resolves.toBe('done');
    expect(t.runReview).toHaveBeenCalledWith(expect.objectContaining({ title: 'Add getUser', files: [expect.objectContaining({ whole: false })] }), expect.objectContaining({ preferences: null, privateCode: true }));
    expect(t.reviews).toHaveLength(1);
    expect(t.reviews[0].comments).toHaveLength(1); // the made-up finding was dropped
    expect(t.reviews[0].body).toContain('1 finding dropped by the quality check');
    expect(t.checks).toEqual([expect.objectContaining({ conclusion: 'neutral', title: '1 issue found (1 high)' })]);
    expect(t.updates.at(-1)).toMatchObject({ status: 'done', githubUrl: 'https://github.com/acme/app/pull/1#review', provider: 'gemini' });
    expect(t.notes).toMatchObject([{ type: 'review_done', userId: 'u1' }]);
  });

  it('adds what the linters find, once, and reads the file at the reviewed commit', async () => {
    const { line, text } = [...parsePatch(patch).lines.values()].find((l) => l.added)!;
    const fileAt = vi.fn(async () => `${'\n'.repeat(line - 1)}${text}\n`);
    const hit = { rule: 'js-eval', line, endLine: line };
    const t = deps({ lint: async (files) => files.map(() => [hit]) }, { fileAt });
    t.runReview.mockResolvedValue({ ...(await t.runReview()), object: { summary: 's', findings: [finding({ line, endLine: line, evidence: text, title: 'eval allows code injection' })] } });
    await processPullRequest('pr-9-1-abc', job, first, t.d);
    expect(fileAt).toHaveBeenCalledWith(7, 'acme/app', 'src/user.js', job.headSha);
    expect(t.reviews[0].comments).toEqual([expect.objectContaining({ path: 'src/user.js', line, body: expect.stringContaining('**Medium · Security: Text is run as code**') })]);
  });

  it.each<[string, boolean, () => Promise<boolean>, boolean]>([
    ['stored as private', true, async () => false, true],
    ['public', false, async () => false, false],
    ['private since we last looked', false, async () => true, true],
    ['unknown because GitHub fails', false, async () => Promise.reject(new Error('502')), true],
  ])('keeps code from free models unless the repository is public: %s', async (_what, stored, isPrivate, privateCode) => {
    const t = deps({ loadRepository: async () => ({ private: stored, reviewMode: 'preview', secondReviewer: false }) }, { isPrivate });
    await expect(processPullRequest('pr-9-1-abc', job, first, t.d)).resolves.toBe('done');
    expect(t.runReview).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ privateCode }));
  });

  it.each(['auto', 'preview'])('lets no secret out of the job (%s)', async (reviewMode) => {
    const secret = `ghp_${'aZ3kQ9mB7x'.repeat(4)}`;
    const lines: string[] = [];
    const t = deps(
      { loadRepository: async () => ({ private: false, reviewMode, secondReviewer: false }), log: pino({ level: 'trace' }, { write: (l: string) => void lines.push(l) }) },
      {
        repoFile: async () => `rules: "Use ${secret}"`,
        pullRequestFiles: async () => [{ filename: 'src/user.js', status: 'modified', additions: 2, deletions: 1, changes: 3, patch: `@@ -1,2 +1,3 @@ f("${secret}")\n const old = "${secret}";\n-const gone = "${secret}";\n+const mine = "${secret}";\n+run(mine);` }],
      },
    );
    const upserts: unknown[] = [];
    t.d.upsertReview = async (_id, data) => (upserts.push(data), { id: 'r1', status: 'queued' });
    // An AI that repeats what it was shown, and wants to "fix" the line.
    t.d.runReview = vi.fn(async (input) => ({ object: { summary: input.files[0]!.numberedPatch, findings: [finding({ line: 2, evidence: 'const mine = "[secret hidden]";', title: 'Odd value', suggestion: 'const mine = "[secret hidden]" + 1;' })] }, provider: 'gemini' as const, model: 'm', inputTokens: 1, outputTokens: 1, durationMs: 1 }));
    await expect(processPullRequest('x', { ...job, title: `Use ${secret}` }, first, t.d)).resolves.toBe('done');
    const everything = JSON.stringify([vi.mocked(t.d.runReview).mock.calls, upserts, t.updates, t.reviews, t.checks, t.notes, lines]);
    expect(everything).not.toContain(secret);
    expect(everything).toContain('[secret hidden]');
    expect(lines.length).toBeGreaterThan(0);
    expect(everything).not.toContain('```suggestion');
  });

  describe('a secret in the pull request', () => {
    const secret = `ghp_${'aZ3kQ9mB7x'.repeat(4)}`;
    const leak = (filename: string) => ({ filename, status: 'modified' as const, additions: 1, deletions: 0, changes: 1, patch: `@@ -0,0 +1 @@\n+TOKEN="${secret}"` });
    const code = { filename: 'src/user.js', status: 'modified' as const, additions: 3, deletions: 1, changes: 4, patch };
    const hardcoded = finding({ path: 'src/b.js', line: 1, title: 'Hardcoded token', evidence: 'TOKEN="[secret hidden]"', suggestion: undefined });

    it('comes first, in one comment, even when the AI saw it too and the comment limit is reached', async () => {
      const t = deps({ maxComments: 1 }, { pullRequestFiles: async () => [code, leak('src/b.js')] });
      t.d.runReview = vi.fn(async () => ({ object: { summary: 's', findings: [hardcoded, finding()] }, provider: 'gemini' as const, model: 'm', inputTokens: 1, outputTokens: 1, durationMs: 1 }));
      await processPullRequest('x', job, first, t.d);
      expect(t.reviews[0].comments).toMatchObject([{ path: 'src/b.js', line: 1, body: expect.stringContaining('**Critical · Security: This looks like a GitHub token**') }, { path: 'src/user.js' }]);
      expect(t.reviews[0].body).toContain('**2 issues found** (1 critical, 1 high)');
      expect(t.reviews[0].body).not.toContain('dropped by the quality check');
      expect(t.updates.at(-1)).toMatchObject({ detectedIssues: [{ type: 'security', severity: 'critical', path: 'src/b.js', line: 1 }, {}] });
      expect(t.notes).toMatchObject([{ type: 'review_critical' }]);
    });

    it('is reported without asking the AI when there is no code to review', async () => {
      const t = deps({}, { pullRequestFiles: async () => [leak('package-lock.json')] });
      await expect(processPullRequest('x', job, first, t.d)).resolves.toBe('done');
      expect(t.runReview).not.toHaveBeenCalled();
      expect(t.reviews[0].comments).toHaveLength(1);
      expect(t.reviews[0].body).toContain('Security scan only');
      expect(t.updates.at(-1)).toMatchObject({ status: 'done', explanation: expect.stringContaining('security scan found') });
    });

    it('is not reported twice', async () => {
      const once = deps({}, { pullRequestFiles: async () => [leak('.env')] });
      await processPullRequest('x', job, first, once.d);
      const again = deps({}, { pullRequestFiles: async () => [leak('.env')], ownReviewComments: async () => once.reviews[0].comments as never });
      await processPullRequest('x', job, first, again.d);
      expect(again.reviews[0].comments).toEqual([]);
      expect(again.checks[0]).toMatchObject({ title: 'No new issues, 1 already reported' });
    });
  });

  describe('a vulnerable package in a lock file', () => {
    const lock = { filename: 'package-lock.json', status: 'modified' as const, additions: 1, deletions: 0, changes: 1 };
    const setup = (isPrivate: boolean, over: Partial<PrDeps> = {}) => {
      const fileAt = vi.fn(async (_i: number, _r: string, _p: string, ref: string) => JSON.stringify({ packages: ref === 'base' ? {} : { 'node_modules/lodash': { version: '4.17.20' } } }));
      const findAdvisories = vi.fn<PrDeps['findAdvisories']>(async (p) => p.map(() => [{ id: 'GHSA-1', aliases: [], summary: 'Command Injection', severity: 'high' as const, affected: [] }]));
      return { ...deps({ loadRepository: async () => ({ private: false, reviewMode: 'auto', secondReviewer: false }), findAdvisories, ...over }, { pullRequestFiles: async () => [lock], fileAt, isPrivate: async () => isPrivate }), findAdvisories };
    };

    it('is in the summary, the check and the saved review, without a comment', async () => {
      const t = setup(false);
      await processPullRequest('x', job, first, t.d);
      expect(t.runReview).not.toHaveBeenCalled();
      expect(t.reviews[0].comments).toEqual([]);
      expect(t.reviews[0].body).toContain('**1 issue found** (1 high).');
      expect(t.reviews[0].body).toContain('### Vulnerable packages\n- **High** `lodash` 4.17.20 has a known security hole, in `package-lock.json`. Command Injection (rated high).');
      expect(t.checks[0]).toMatchObject({ conclusion: 'neutral', title: '1 issue found (1 high)' });
      expect(t.updates.at(-1)).toMatchObject({ detectedIssues: [{ path: 'package-lock.json', line: null, severity: 'high' }] });
    });

    it('is never looked up when GitHub says the repository is private now', async () => {
      const t = setup(true);
      await processPullRequest('x', job, first, t.d);
      expect(t.findAdvisories).not.toHaveBeenCalled();
      expect(t.updates.at(-1)).toMatchObject({ status: 'done', notes: expect.arrayContaining([expect.stringContaining('this repository is private')]) });
    });
  });

  it('preview mode saves the exact review and leaves GitHub untouched', async () => {
    const createCheckRun = vi.fn(async () => 55);
    const t = deps({ loadRepository: async () => ({ private: true, reviewMode: 'preview', secondReviewer: false }) }, { createCheckRun });
    await expect(processPullRequest('pr-9-1-abc', job, first, t.d)).resolves.toBe('done');
    expect(t.reviews).toEqual([]);
    expect(createCheckRun).not.toHaveBeenCalled();
    expect(t.checks).toEqual([]);
    const saved = t.updates.at(-1) as { githubDraft: { body: string; comments: unknown[] } };
    expect(saved).toMatchObject({ status: 'done', githubUrl: null, publishState: 'preview', githubDraft: { repositoryId: 9, headSha: 'abc1234def', check: { conclusion: 'neutral' } } });
    expect(t.notes).toMatchObject([{ title: 'Review ready to publish' }]);

    // Publishing later posts the same thing automatic mode would have.
    const auto = deps();
    await processPullRequest('pr-9-1-abc', job, first, auto.d);
    expect(auto.reviews[0]).toMatchObject({ body: saved.githubDraft.body, comments: saved.githubDraft.comments });
    expect(auto.updates.at(-1)).not.toHaveProperty('publishState');
  });

  describe('after an earlier review', () => {
    const file = (p: string): GithubPrFile => ({ filename: 'src/user.js', status: 'modified', additions: 1, deletions: 0, changes: 1, patch: p });
    // Only line 13 is new since the last review; the finding sits on line 2.
    const later = '@@ -12,2 +12,3 @@\n const x = 1;\n+const y = 2;\n const z = 3;';
    const again = (severity: PrFinding['severity'], changes: GithubPrFile[] | null = [file(later)]) => {
      const t = deps({ lastPostedSha: async () => 'old1234567' }, { changesSince: async () => changes });
      t.d.runReview = vi.fn(async () => ({ object: { summary: 's', findings: [finding({ severity }), finding({ title: 'new', severity: 'low', line: 13, evidence: 'const y = 2;' })] }, provider: 'gemini' as const, model: 'm', inputTokens: 1, outputTokens: 1, durationMs: 1 }));
      return t;
    };

    it('shows the AI the whole pull request with the new lines marked, and drops small issues in older code', async () => {
      const t = again('medium');
      await processPullRequest('x', job, first, t.d);
      expect(t.d.runReview).toHaveBeenCalledWith(expect.objectContaining({ files: [expect.objectContaining({ newLines: '13', numberedPatch: expect.stringContaining('2 + ') })] }), expect.anything());
      expect(t.reviews[0].comments).toMatchObject([{ line: 13 }]);
      expect(t.reviews[0].body).toContain('since `old1234`');
      expect(t.reviews[0].body).toContain('1 smaller issue in older code not shown');
      expect(t.updates.at(-1)).toMatchObject({ comparedToSha: 'old1234567' });
    });

    it('still reports serious problems in older code', async () => {
      const t = again('high');
      await processPullRequest('x', job, first, t.d);
      expect(t.reviews[0].comments).toMatchObject([{ line: 2 }, { line: 13 }]);
    });

    it('reviews everything after a force-push', async () => {
      const t = again('medium', null);
      await processPullRequest('x', job, first, t.d);
      expect(t.reviews[0].comments).toHaveLength(2);
      expect(t.updates.at(-1)).toMatchObject({ comparedToSha: null });
    });
  });

  it('waits when the pull request is at another commit, then leaves it to the newer job', async () => {
    const moved = () => deps({}, { pullRequestHead: async () => 'fff0000' });
    const t = moved();
    await expect(processPullRequest('x', job, first, t.d)).rejects.toThrow('pull request is at fff0000');
    expect(t.updates.at(-1)).toEqual({ status: 'queued' });
    const last = moved();
    await expect(processPullRequest('x', job, { number: 3, max: 3, nextDelayMs: 0 }, last.d)).resolves.toBe('skipped');
    expect(last.runReview).not.toHaveBeenCalled();
    expect(last.reviews).toEqual([]);
    expect(last.notes).toEqual([]);
  });

  describe('.codesage.yml', () => {
    const withConfig = (text: string, mode = 'auto') => deps({ loadRepository: async () => ({ private: false, reviewMode: mode, secondReviewer: false }) }, { repoFile: async () => text });

    it('adds its strictness and rules to the workspace settings', async () => {
      const t = withConfig('strictness: strict\nrules: Money is in cents.');
      t.d.loadPreferences = async () => ({ strictness: 'relaxed', focusAreas: ['bug'], defaultLanguage: null, customInstructions: 'Be kind.' });
      await processPullRequest('x', job, first, t.d);
      expect(t.runReview).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ preferences: { strictness: 'strict', focusAreas: ['bug'], defaultLanguage: null, customInstructions: 'Be kind.\nMoney is in cents.' } }));
    });

    it('skips ignored files, says so, and never calls the AI when nothing is left', async () => {
      const t = withConfig('ignore: ["src/**"]');
      await processPullRequest('x', job, first, t.d);
      expect(t.runReview).not.toHaveBeenCalled();
      expect(t.updates.at(-1)).toMatchObject({ notes: ['Files reviewed: 0', 'Skipped: `src/user.js` (ignored in .codesage.yml)'] });
    });

    it('can hold a review back but never switch posting on', async () => {
      const held = withConfig('auto_post: false');
      await processPullRequest('x', job, first, held.d);
      expect(held.reviews).toEqual([]);
      expect(held.checks).toEqual([]);
      expect(held.updates.at(-1)).toMatchObject({ publishState: 'preview' });

      const pushy = withConfig('auto_post: true', 'preview');
      await processPullRequest('x', job, first, pushy.d);
      expect(pushy.reviews).toEqual([]);
      expect(pushy.updates.at(-1)).toMatchObject({ publishState: 'preview' });
    });

    it('holds the review back when the file is broken, and retries when it cannot be read', async () => {
      const t = withConfig('auto_post: "nope"');
      await processPullRequest('x', job, first, t.d);
      expect(t.reviews).toEqual([]);
      expect((t.updates.at(-1) as { notes: string[] }).notes.at(-1)).toContain('auto_post: use true or false');

      const down = deps({}, { repoFile: async () => Promise.reject(new Error('fetch failed')) });
      await expect(processPullRequest('x', job, first, down.d)).rejects.toThrow('fetch failed');
      expect(down.reviews).toEqual([]);
    });

    it('tells the author that a pull request cannot change its own rules', async () => {
      const t = deps({}, { pullRequestFiles: async () => [{ filename: 'src/user.js', status: 'modified', additions: 3, deletions: 1, changes: 4, patch }, { filename: '.codesage.yml', status: 'added', additions: 1, deletions: 0, changes: 1, patch: '@@ -0,0 +1 @@\n+ignore: ["**"]' }] });
      await processPullRequest('x', job, first, t.d);
      expect(t.reviews[0].comments).toHaveLength(1);
      expect(t.reviews[0].body).toContain('count only once they are on the default branch');
      // A new file is shown to the AI completely, a changed one only in parts.
      expect(t.runReview).toHaveBeenCalledWith(expect.objectContaining({ files: [expect.objectContaining({ whole: false }), expect.objectContaining({ path: '.codesage.yml', whole: true })] }), expect.anything());
    });
  });

  it('leaves out a problem commented on earlier, even when the AI words it differently', async () => {
    const [k] = applyQualityGate([finding({ title: 'Lookup always matches the first user' })], patches).kept;
    const earlier = { path: k.path, line: k.line, body: commentBody(k) };
    const t = deps({}, { ownReviewComments: async () => [earlier] });
    await processPullRequest('x', job, first, t.d);
    expect(t.reviews[0].comments).toEqual([]);
    expect(t.reviews[0].body).toContain('**No new issues found.** 1 issue already reported');
    expect(t.checks[0]).toMatchObject({ conclusion: 'neutral', title: 'No new issues, 1 already reported' });
  });

  it('tries again later when the earlier comments cannot be read, without posting or calling the AI', async () => {
    const t = deps({}, { ownReviewComments: async () => Promise.reject(new Error('fetch failed')) });
    await expect(processPullRequest('x', job, first, t.d)).rejects.toThrow('fetch failed');
    expect(t.runReview).not.toHaveBeenCalled();
    expect(t.reviews).toEqual([]);
    expect(t.updates.at(-1)).toEqual({ status: 'queued' });
  });

  it('skips suspended installations and commits that were already reviewed', async () => {
    const suspended = deps({ loadInstallation: async () => ({ organizationId: 'o', installedById: null, suspended: true }) });
    await expect(processPullRequest('x', job, first, suspended.d)).resolves.toBe('skipped');
    const done = deps({ upsertReview: async () => ({ id: 'r1', status: 'done' }) });
    await expect(processPullRequest('x', job, first, done.d)).resolves.toBe('skipped');
    expect(done.reviews).toHaveLength(0);
  });

  it('finishes with success and no AI call when nothing is reviewable', async () => {
    const t = deps({}, { pullRequestFiles: async () => [{ filename: 'yarn.lock', status: 'modified', additions: 1, deletions: 1, changes: 2, patch: '@@ -1 +1 @@\n+x' }] });
    await processPullRequest('x', job, first, t.d);
    expect(t.runReview).not.toHaveBeenCalled();
    expect(t.checks[0]).toMatchObject({ conclusion: 'success', title: 'Nothing to review' });
  });

  it('falls back to a summary-only review when GitHub rejects a comment position', async () => {
    const createReview = vi
      .fn()
      .mockRejectedValueOnce(new GithubError('Unprocessable', 422))
      .mockResolvedValueOnce({ html_url: 'https://github.com/x' });
    const t = deps({}, { createReview });
    await processPullRequest('x', job, first, t.d);
    expect(createReview).toHaveBeenCalledTimes(2);
    const second = createReview.mock.calls[1][3];
    expect(second.comments).toEqual([]);
    expect(second.body).toContain('### Issues');
  });

  it('keeps going when the check run cannot be created', async () => {
    const t = deps({}, { createCheckRun: async () => Promise.reject(new Error('no checks permission')) });
    await expect(processPullRequest('x', job, first, t.d)).resolves.toBe('done');
    expect(t.checks).toEqual([]);
  });

  it('re-queues on a temporary failure and marks failed + notifies on the last attempt', async () => {
    const boom = deps({ runReview: async () => Promise.reject(new Error('503 overloaded')) });
    await expect(processPullRequest('x', job, first, boom.d)).rejects.toThrow('503');
    expect(boom.updates.at(-1)).toEqual({ status: 'queued' });

    const last = deps({ runReview: async () => Promise.reject(new Error('503 overloaded')) });
    await expect(processPullRequest('x', job, { number: 3, max: 3, nextDelayMs: 0 }, last.d)).rejects.toThrow('503');
    expect(last.updates.at(-1)).toMatchObject({ status: 'failed' });
    expect(last.notes).toMatchObject([{ type: 'review_failed' }]);
  });
});
