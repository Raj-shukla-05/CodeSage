import { generateKeyPairSync, createVerify } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createAppJwt, createGithubApp, GithubError } from '../src/app';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const config = { appId: '42', slug: 'codesage-test', clientId: 'Iv1', clientSecret: 'shh', privateKey };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('createAppJwt', () => {
  it('signs a 10-minute RS256 token for the app id', () => {
    const now = Date.UTC(2026, 0, 1);
    const jwt = createAppJwt('42', privateKey, now);
    const [h, p, s] = jwt.split('.');
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    expect(payload.iss).toBe('42');
    expect(payload.exp - payload.iat).toBe(600);
    expect(payload.iat).toBe(now / 1000 - 60);
    expect(createVerify('RSA-SHA256').update(`${h}.${p}`).verify(publicKey, Buffer.from(s, 'base64url'))).toBe(true);
  });
});

describe('installation tokens', () => {
  it('caches the token until 5 minutes before expiry', async () => {
    let t = Date.UTC(2026, 0, 1);
    const fetch = vi.fn(async () => json({ token: `tok${fetch.mock.calls.length}`, expires_at: new Date(t + 3600_000).toISOString() }));
    const gh = createGithubApp(config, { fetch: fetch as unknown as typeof globalThis.fetch, now: () => t });
    expect(await gh.installationToken(7)).toBe('tok1');
    t += 50 * 60_000;
    expect(await gh.installationToken(7)).toBe('tok1');
    t += 6 * 60_000;
    expect(await gh.installationToken(7)).toBe('tok2');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('changesSince and repoFile', () => {
  const withAnswer = (body: unknown, status = 200) => {
    const fetch = vi.fn(async (url: string) => (url.includes('access_tokens') ? json({ token: 't', expires_at: '2099-01-01T00:00:00Z' }) : json(body, status)));
    return { gh: createGithubApp(config, { fetch: fetch as unknown as typeof globalThis.fetch }), fetch };
  };
  it('reads a file at one commit as text, and finds where a pull request started', async () => {
    const t = withAnswer({ merge_base_commit: { sha: 'm' } });
    expect(await t.gh.mergeBase(1, 'a/b', 'x', 'y')).toBe('m');
    expect(await t.gh.fileAt(1, 'a/b', 'web app/lock.json', 'y')).toBe('{"merge_base_commit":{"sha":"m"}}');
    expect(t.fetch.mock.calls.at(-1)![0]).toBe('https://api.github.com/repos/a/b/contents/web%20app/lock.json?ref=y');
    expect(await withAnswer({}, 404).gh.fileAt(1, 'a/b', 'x', 'y')).toBeNull();
    await expect(withAnswer({}, 500).gh.fileAt(1, 'a/b', 'x', 'y')).rejects.toThrow('500');
  });
  it('downloads the repository at one commit, unless it is too large', async () => {
    const t = withAnswer({ a: 1 });
    expect(Buffer.from((await t.gh.repoArchive(1, 'a/b', 'abc'))!).toString()).toBe('{"a":1}');
    expect(t.fetch.mock.calls.at(-1)![0]).toBe('https://api.github.com/repos/a/b/tarball/abc');
    expect(await t.gh.repoArchive(1, 'a/b', 'abc', 3)).toBeNull();
    await expect(withAnswer({}, 404).gh.repoArchive(1, 'a/b', 'abc')).rejects.toMatchObject({ status: 404 });
  });
  it('asks for the newest commit of a branch, also one with a slash', async () => {
    const t = withAnswer({ commit: { sha: 'abc' } });
    expect(await t.gh.branchHead(1, 'a/b', 'release/1')).toBe('abc');
    expect(t.fetch.mock.calls.at(-1)![0]).toBe('https://api.github.com/repos/a/b/branches/release%2F1');
  });
  it('returns the files only when the old commit is an ancestor', async () => {
    const files = [{ filename: 'a.ts' }];
    expect(await withAnswer({ status: 'ahead', files }).gh.changesSince(1, 'a/b', 'x', 'y')).toEqual(files);
    expect(await withAnswer({ status: 'diverged', files }).gh.changesSince(1, 'a/b', 'x', 'y')).toBeNull();
    expect(await withAnswer({ status: 'ahead', files: Array(300).fill(files[0]) }).gh.changesSince(1, 'a/b', 'x', 'y')).toBeNull();
    expect(await withAnswer({ message: 'Not Found' }, 404).gh.changesSince(1, 'a/b', 'x', 'y')).toBeNull();
    await expect(withAnswer({ message: 'oops' }, 500).gh.changesSince(1, 'a/b', 'x', 'y')).rejects.toMatchObject({ status: 500 });
  });
  it('tells its own findings from its answers and from other people', async () => {
    const votes = [{ content: '+1', user: { login: 'a' } }, { content: 'heart', user: { login: 'b' } }, { content: '-1', user: { login: 'c' } }, { content: '+1', user: null }];
    expect(await withAnswer(votes).gh.commentVotes(1, 'a/b', 2)).toEqual([{ login: 'a', up: true }, { login: 'c', up: false }]);
    const c = (id: number, login: string, over = {}) => ({ id, path: 'a.ts', line: 1, body: 'b' + id, user: { login }, ...over });
    const { gh } = withAnswer([c(1, 'codesage-test[bot]'), c(2, 'dev', { in_reply_to_id: 1 }), c(3, 'codesage-test[bot]', { in_reply_to_id: 1 })]);
    expect((await gh.ownReviewComments(1, 'a/b', 2)).map((x) => x.body)).toEqual(['b1']);
  });
  it('knows who may push', async () => {
    for (const [permission, ok] of [['admin', true], ['write', true], ['read', false], ['none', false]] as const) expect(await withAnswer({ permission }).gh.canWrite(1, 'a/b', 'dev')).toBe(ok);
    expect(await withAnswer({ message: 'Not Found' }, 404).gh.canWrite(1, 'a/b', 'dev')).toBe(false);
    await expect(withAnswer({ message: 'oops' }, 500).gh.canWrite(1, 'a/b', 'dev')).rejects.toMatchObject({ status: 500 });
  });
  it('reads a file from the default branch', async () => {
    const { gh, fetch } = withAnswer({ type: 'file', content: Buffer.from('strictness: strict').toString('base64') });
    expect(await gh.repoFile(1, 'a/b', '.codesage.yml')).toBe('strictness: strict');
    expect(fetch).toHaveBeenLastCalledWith('https://api.github.com/repos/a/b/contents/.codesage.yml', expect.anything());
    expect(await withAnswer({ message: 'Not Found' }, 404).gh.repoFile(1, 'a/b', '.codesage.yml')).toBeNull();
    await expect(withAnswer({ message: 'oops' }, 500).gh.repoFile(1, 'a/b', 'x')).rejects.toMatchObject({ status: 500 });
  });
});

describe('isPrivate', () => {
  it('only calls a repository public when GitHub clearly says so', async () => {
    const ask = (body: unknown) => {
      const fetch = vi.fn(async (url: string) => json(url.includes('access_tokens') ? { token: 't', expires_at: '2099-01-01T00:00:00Z' } : body));
      return createGithubApp(config, { fetch: fetch as unknown as typeof globalThis.fetch }).isPrivate(1, 'a/b');
    };
    expect([await ask({ private: false }), await ask({ private: true }), await ask({})]).toEqual([false, true, true]);
  });
});

describe('userInstallations', () => {
  it('keeps only installations of this app', async () => {
    const fetch = vi.fn(async () => json({ installations: [
      { id: 1, app_id: 42, account: { login: 'a', id: 1, type: 'User' }, repository_selection: 'all', suspended_at: null },
      { id: 2, app_id: 99, account: { login: 'b', id: 2, type: 'User' }, repository_selection: 'all', suspended_at: null },
    ] }));
    const gh = createGithubApp(config, { fetch: fetch as unknown as typeof globalThis.fetch });
    expect((await gh.userInstallations('u')).map((i) => i.id)).toEqual([1]);
  });
});

describe('errors', () => {
  it('throws GithubError with the status', async () => {
    const fetch = vi.fn(async () => json({ message: 'Bad credentials' }, 401));
    const gh = createGithubApp(config, { fetch: fetch as unknown as typeof globalThis.fetch });
    await expect(gh.userInstallations('u')).rejects.toMatchObject({ status: 401 });
    await expect(gh.userInstallations('u')).rejects.toBeInstanceOf(GithubError);
  });

  it('treats uninstalling a missing installation as done', async () => {
    const fetch = vi.fn(async () => json({ message: 'Not Found' }, 404));
    const gh = createGithubApp(config, { fetch: fetch as unknown as typeof globalThis.fetch });
    await expect(gh.deleteInstallation(5)).resolves.toBeUndefined();
  });
});
