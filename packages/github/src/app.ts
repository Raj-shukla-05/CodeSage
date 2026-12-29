import { createSign } from 'node:crypto';
import type { GithubAppConfig } from './config';
import { githubFetch, withRetry } from './http';
import type { PostedComment } from './reported';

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

export interface GithubPrFile {
  filename: string;
  status: 'added' | 'removed' | 'modified' | 'renamed' | 'copied' | 'changed' | 'unchanged';
  additions: number;
  deletions: number;
  changes: number;
  /** Missing for binary files and very large diffs. */
  patch?: string;
}

export interface GithubReviewComment {
  path: string;
  /** Last line of the comment (new file). */
  line: number;
  side: 'RIGHT';
  /** First line, for multi-line comments. */
  start_line?: number;
  start_side?: 'RIGHT';
  body: string;
}

export interface GithubReviewInput {
  commit_id: string;
  body: string;
  comments: GithubReviewComment[];
}

/** A comment on the diff, by anyone. */
export interface DiffComment extends PostedComment {
  id: number;
  /** The first comment of the thread, when this is a reply. */
  in_reply_to_id?: number;
  user: { login: string } | null;
  created_at: string;
  /** How many of each emoji. Who gave them takes another request. */
  reactions?: { '+1': number; '-1': number };
}

type Fetch = typeof fetch;

export function createGithubApp(config: GithubAppConfig, opts: { fetch?: Fetch; now?: () => number; retryDelayMs?: number } = {}) {
  const doFetch = withRetry(opts.fetch ?? githubFetch, { delayMs: opts.retryDelayMs });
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

  const botLogin = `${config.slug}[bot]`;

  /** Every comment on the diff, oldest first (at most 1000). */
  async function reviewComments(installationId: number, repo: string, number: number): Promise<DiffComment[]> {
    const auth = `token ${await installationToken(installationId)}`;
    const out: DiffComment[] = [];
    for (let page = 1; page <= 10; page++) {
      const res = await call<DiffComment[]>(`/repos/${repo}/pulls/${number}/comments?per_page=100&page=${page}`, auth);
      out.push(...res);
      if (res.length < 100) break;
    }
    return out;
  }

  const post = async <T>(installationId: number, path: string, body: unknown) =>
    call<T>(path, `token ${await installationToken(installationId)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  return {
    config,
    botLogin,
    reviewComments,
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

    /** Changed files of a pull request (GitHub caps this list at 3000 files). */
    async pullRequestFiles(installationId: number, repo: string, number: number, maxFiles = 300): Promise<GithubPrFile[]> {
      const auth = `token ${await installationToken(installationId)}`;
      const out: GithubPrFile[] = [];
      for (let page = 1; out.length < maxFiles && page <= 30; page++) {
        const res = await call<GithubPrFile[]>(`/repos/${repo}/pulls/${number}/files?per_page=100&page=${page}`, auth);
        out.push(...res);
        if (res.length < 100) break;
      }
      return out.slice(0, maxFiles);
    },

    /** Whether the repository is private right now. Anything but a clear "public" counts as private. */
    async isPrivate(installationId: number, repo: string): Promise<boolean> {
      const auth = `token ${await installationToken(installationId)}`;
      return (await call<{ private?: boolean }>(`/repos/${repo}`, auth)).private !== false;
    },

    /** Text of one file on the default branch, or null when it doesn't exist. */
    async repoFile(installationId: number, repo: string, path: string): Promise<string | null> {
      const auth = `token ${await installationToken(installationId)}`;
      try {
        // No `ref`: GitHub then reads the default branch, never the pull request.
        const res = await call<{ type?: string; content?: string }>(`/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, auth);
        return res.type === 'file' ? Buffer.from(res.content ?? '', 'base64').toString('utf8') : null;
      } catch (e) {
        if (e instanceof GithubError && e.status === 404) return null;
        throw e;
      }
    },

    /** Problems this app already commented on (to avoid repeating itself). Its answers to questions don't count. */
    async ownReviewComments(installationId: number, repo: string, number: number): Promise<PostedComment[]> {
      const all = await reviewComments(installationId, repo, number);
      return all.filter((c) => c.user?.login === botLogin && !c.in_reply_to_id).map(({ path, line, start_line, body }) => ({ path, line, start_line, body }));
    },

    /** Who gave a comment on the diff a thumbs up or down (the first 100 reactions). */
    async commentVotes(installationId: number, repo: string, commentId: number): Promise<{ login: string; up: boolean }[]> {
      const auth = `token ${await installationToken(installationId)}`;
      const res = await call<{ content: string; user: { login: string } | null }[]>(`/repos/${repo}/pulls/comments/${commentId}/reactions?per_page=100`, auth);
      return res.flatMap((r) => (r.user && (r.content === '+1' || r.content === '-1') ? [{ login: r.user.login, up: r.content === '+1' }] : []));
    },

    /** Whether someone may push to the repository. Strangers get false. */
    async canWrite(installationId: number, repo: string, login: string): Promise<boolean> {
      const auth = `token ${await installationToken(installationId)}`;
      try {
        const res = await call<{ permission: string }>(`/repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`, auth);
        return res.permission === 'write' || res.permission === 'admin';
      } catch (e) {
        if (e instanceof GithubError && e.status === 404) return false;
        throw e;
      }
    },

    /** This app's comments in the main conversation since a moment. */
    async ownConversation(installationId: number, repo: string, number: number, since: string): Promise<string[]> {
      const auth = `token ${await installationToken(installationId)}`;
      const out: string[] = [];
      for (let page = 1; page <= 10; page++) {
        const res = await call<{ body: string | null; user: { login: string } | null }[]>(`/repos/${repo}/issues/${number}/comments?since=${encodeURIComponent(since)}&per_page=100&page=${page}`, auth);
        out.push(...res.filter((c) => c.user?.login === botLogin).map((c) => c.body ?? ''));
        if (res.length < 100) break;
      }
      return out;
    },

    /** Answers in a thread on the diff (`threadId` = its first comment), or in the main conversation. */
    async postReply(installationId: number, repo: string, number: number, threadId: number | null, body: string): Promise<void> {
      await post(installationId, threadId === null ? `/repos/${repo}/issues/${number}/comments` : `/repos/${repo}/pulls/${number}/comments/${threadId}/replies`, { body });
    },

    /**
     * What changed from `base` to `head`, or null when that can't be told: the old
     * commit is gone or not an ancestor any more (force-push, rebase), or the list of
     * files is cut off (GitHub returns at most 300).
     */
    async changesSince(installationId: number, repo: string, base: string, head: string): Promise<GithubPrFile[] | null> {
      const auth = `token ${await installationToken(installationId)}`;
      try {
        // per_page counts commits, which we don't need; the files all come on page 1.
        const res = await call<{ status: string; files?: GithubPrFile[] }>(`/repos/${repo}/compare/${base}...${head}?per_page=1&page=1`, auth);
        return res.status === 'ahead' && res.files && res.files.length < 300 ? res.files : null;
      } catch (e) {
        if (e instanceof GithubError && (e.status === 404 || e.status === 422)) return null;
        throw e;
      }
    },

    /** The commit a pull request started from: what the base branch got since then isn't its doing. */
    async mergeBase(installationId: number, repo: string, base: string, head: string): Promise<string> {
      const auth = `token ${await installationToken(installationId)}`;
      return (await call<{ merge_base_commit: { sha: string } }>(`/repos/${repo}/compare/${base}...${head}?per_page=1&page=1`, auth)).merge_base_commit.sha;
    },

    /** A file at one commit, also a large one; null when it doesn't exist there. */
    async fileAt(installationId: number, repo: string, path: string, ref: string): Promise<string | null> {
      const auth = `token ${await installationToken(installationId)}`;
      const url = `/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`;
      const res = await doFetch(`${API}${url}`, { headers: { accept: 'application/vnd.github.raw+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'codesage', authorization: auth } });
      if (res.status === 404) return null;
      if (!res.ok) throw new GithubError(`GitHub GET ${url} failed: ${res.status}`, res.status);
      return res.text();
    },

    /** The whole repository at one commit, as .tar.gz. Null when it is larger than `maxBytes`. */
    async repoArchive(installationId: number, repo: string, ref: string, maxBytes = 30 * 1024 * 1024): Promise<Uint8Array | null> {
      const auth = `token ${await installationToken(installationId)}`;
      const url = `/repos/${repo}/tarball/${encodeURIComponent(ref)}`;
      const res = await doFetch(`${API}${url}`, { signal: AbortSignal.timeout(30_000), headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'codesage', authorization: auth } });
      if (!res.ok || !res.body) throw new GithubError(`GitHub GET ${url} failed: ${res.status}`, res.status);
      // GitHub doesn't say the size beforehand.
      const parts: Uint8Array[] = [];
      let size = 0;
      const reader = res.body.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        size += part.value.length;
        if (size > maxBytes) {
          await reader.cancel();
          return null;
        }
        parts.push(part.value);
      }
      return Buffer.concat(parts);
    },

    /** The newest commit of a branch. */
    async branchHead(installationId: number, repo: string, branch: string): Promise<string> {
      const auth = `token ${await installationToken(installationId)}`;
      return (await call<{ commit: { sha: string } }>(`/repos/${repo}/branches/${encodeURIComponent(branch)}`, auth)).commit.sha;
    },

    /** Commit the pull request currently points at. */
    async pullRequestHead(installationId: number, repo: string, number: number): Promise<string> {
      const auth = `token ${await installationToken(installationId)}`;
      return (await call<{ head: { sha: string } }>(`/repos/${repo}/pulls/${number}`, auth)).head.sha;
    },

    /** Reviews this app already posted on the PR. */
    async ownReviews(installationId: number, repo: string, number: number): Promise<{ body: string; html_url: string }[]> {
      const auth = `token ${await installationToken(installationId)}`;
      const bot = `${config.slug}[bot]`;
      const out: { body: string; html_url: string }[] = [];
      for (let page = 1; page <= 10; page++) {
        const res = await call<{ body: string | null; html_url: string; user: { login: string } | null }[]>(`/repos/${repo}/pulls/${number}/reviews?per_page=100&page=${page}`, auth);
        out.push(...res.filter((r) => r.user?.login === bot).map((r) => ({ body: r.body ?? '', html_url: r.html_url })));
        if (res.length < 100) break;
      }
      return out;
    },

    /** One review = summary + all inline comments, so the author gets a single notification. */
    async createReview(installationId: number, repo: string, number: number, review: GithubReviewInput): Promise<{ id: number; html_url: string }> {
      const auth = `token ${await installationToken(installationId)}`;
      return call(`/repos/${repo}/pulls/${number}/reviews`, auth, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...review, event: 'COMMENT' }),
      });
    },

    async createCheckRun(installationId: number, repo: string, headSha: string, name: string): Promise<number> {
      const auth = `token ${await installationToken(installationId)}`;
      const res = await call<{ id: number }>(`/repos/${repo}/check-runs`, auth, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, head_sha: headSha, status: 'in_progress', started_at: new Date(now()).toISOString() }),
      });
      return res.id;
    },

    async completeCheckRun(
      installationId: number,
      repo: string,
      checkRunId: number,
      result: { conclusion: 'success' | 'neutral' | 'failure'; title: string; summary: string; detailsUrl?: string },
    ): Promise<void> {
      const auth = `token ${await installationToken(installationId)}`;
      await call(`/repos/${repo}/check-runs/${checkRunId}`, auth, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          status: 'completed',
          conclusion: result.conclusion,
          completed_at: new Date(now()).toISOString(),
          ...(result.detailsUrl ? { details_url: result.detailsUrl } : {}),
          output: { title: result.title.slice(0, 250), summary: result.summary.slice(0, 60_000) },
        }),
      });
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
