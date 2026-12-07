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
