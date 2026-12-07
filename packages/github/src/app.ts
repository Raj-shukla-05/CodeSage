import { createSign } from 'node:crypto';
import type { GithubAppConfig } from './config';

const API = 'https://api.github.com';
const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');

export class GithubError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Short-lived (10 min) JWT that identifies the app itself. Backdated 60s for clock drift. */
export function createAppJwt(appId: string, privateKey: string, now = Date.now()): string {
  const iat = Math.floor(now / 1000) - 60;
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ iat, exp: iat + 600, iss: appId }));
  const signature = createSign('RSA-SHA256').update(`${header}.${payload}`).sign(privateKey);
  return `${header}.${payload}.${b64url(signature)}`;
}

export interface GithubAccount { login: string; id: number; type: string }
export interface GithubInstallationInfo {
  id: number;
  account: GithubAccount;
  repository_selection: 'all' | 'selected';
  suspended_at: string | null;
  app_id: number;
}
export interface GithubRepo {
  id: number;
  full_name: string;
  private: boolean;
  default_branch: string;
  html_url: string;
}

type Fetch = typeof fetch;

export function createGithubApp(config: GithubAppConfig, opts: { fetch?: Fetch; now?: () => number } = {}) {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const tokens = new Map<number, { token: string; expiresAt: number }>();

  async function call<T>(path: string, auth: string, init: RequestInit = {}): Promise<T> {
    const res = await doFetch(path.startsWith('http') ? path : `${API}${path}`, {
      ...init,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'codesage',
        authorization: auth,
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new GithubError(`GitHub ${init.method ?? 'GET'} ${path} failed: ${res.status} ${body?.message ?? ''}`.trim(), res.status);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  const appAuth = () => `Bearer ${createAppJwt(config.appId, config.privateKey, now())}`;

  /** Installation token (1 hour), cached until 5 minutes before it expires. */
  async function installationToken(installationId: number): Promise<string> {
    const hit = tokens.get(installationId);
    if (hit && hit.expiresAt - 5 * 60_000 > now()) return hit.token;
    const res = await call<{ token: string; expires_at: string }>(`/app/installations/${installationId}/access_tokens`, appAuth(), { method: 'POST' });
    tokens.set(installationId, { token: res.token, expiresAt: Date.parse(res.expires_at) });
    return res.token;
  }

  return {
    config,
    installUrl: (state: string) => `https://github.com/apps/${config.slug}/installations/new?state=${encodeURIComponent(state)}`,
    authorizeUrl: (state: string, redirectUri: string) =>
      `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(config.clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`,
    manageUrl: (inst: { id: number; accountLogin: string; accountType: string }) =>
      inst.accountType === 'Organization'
        ? `https://github.com/organizations/${inst.accountLogin}/settings/installations/${inst.id}`
        : `https://github.com/settings/installations/${inst.id}`,

    /** Swap the OAuth `code` from the callback for a user access token (not stored). */
    async exchangeCode(code: string, redirectUri: string): Promise<string> {
      const res = await doFetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'codesage' },
        body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code, redirect_uri: redirectUri }),
      });
      const body = (await res.json().catch(() => null)) as { access_token?: string; error_description?: string } | null;
      if (!res.ok || !body?.access_token) throw new GithubError(`GitHub code exchange failed: ${body?.error_description ?? res.status}`, res.status);
      return body.access_token;
    },

    /** Installations of this app the user can access — the proof that they really own an installation id. */
    async userInstallations(userToken: string): Promise<GithubInstallationInfo[]> {
      const out: GithubInstallationInfo[] = [];
      for (let page = 1; page <= 10; page++) {
        const res = await call<{ installations: GithubInstallationInfo[] }>(`/user/installations?per_page=100&page=${page}`, `Bearer ${userToken}`);
        out.push(...res.installations);
        if (res.installations.length < 100) break;
      }
      return out.filter((i) => String(i.app_id) === config.appId);
    },

    installationToken,

    /** Repositories this installation can see. */
    async installationRepos(installationId: number): Promise<GithubRepo[]> {
      const auth = `token ${await installationToken(installationId)}`;
      const out: GithubRepo[] = [];
      for (let page = 1; page <= 50; page++) {
        const res = await call<{ repositories: GithubRepo[] }>(`/installation/repositories?per_page=100&page=${page}`, auth);
        out.push(...res.repositories);
        if (res.repositories.length < 100) break;
      }
      return out;
    },

    /** Uninstall the app from that account. 404 = already gone, treated as success. */
    async deleteInstallation(installationId: number): Promise<void> {
      tokens.delete(installationId);
      try {
        await call(`/app/installations/${installationId}`, appAuth(), { method: 'DELETE' });
      } catch (e) {
        if (!(e instanceof GithubError && e.status === 404)) throw e;
      }
    },
  };
}

export type GithubApp = ReturnType<typeof createGithubApp>;
