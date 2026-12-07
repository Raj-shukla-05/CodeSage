import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

export interface GithubAppConfig {
  appId: string;
  slug: string;
  clientId: string;
  clientSecret: string;
  privateKey: string;
}

/** Walks up from `start` to the folder holding pnpm-workspace.yaml (the repo root). */
function repoRoot(start: string): string {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir;
    const up = dirname(dir);
    if (up === dir) return resolve(start);
    dir = up;
  }
}

/**
 * Reads the GitHub App settings from the environment. Returns null when the app
 * isn't configured (all GITHUB_APP_* unset). A relative key path is resolved
 * from the repo root, so web and worker can share one value.
 */
export function loadGithubAppConfig(env: NodeJS.ProcessEnv = process.env): GithubAppConfig | null {
  const { GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET, GITHUB_APP_PRIVATE_KEY_PATH, GITHUB_APP_PRIVATE_KEY } = env;
  if (!GITHUB_APP_ID || !GITHUB_APP_SLUG || !GITHUB_APP_CLIENT_ID || !GITHUB_APP_CLIENT_SECRET) return null;
  let privateKey = GITHUB_APP_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!privateKey && GITHUB_APP_PRIVATE_KEY_PATH) {
    const path = isAbsolute(GITHUB_APP_PRIVATE_KEY_PATH) ? GITHUB_APP_PRIVATE_KEY_PATH : join(repoRoot(process.cwd()), GITHUB_APP_PRIVATE_KEY_PATH);
    privateKey = readFileSync(path, 'utf8');
  }
  if (!privateKey) return null;
  return { appId: GITHUB_APP_ID, slug: GITHUB_APP_SLUG, clientId: GITHUB_APP_CLIENT_ID, clientSecret: GITHUB_APP_CLIENT_SECRET, privateKey };
}
