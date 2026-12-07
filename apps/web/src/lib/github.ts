import { createGithubApp, loadGithubAppConfig, type GithubApp } from '@codesage/github';
import { prisma } from '@codesage/db';

export const STATE_COOKIE = 'cs_gh_state';

let app: GithubApp | null | undefined;

/** The GitHub App client, or null when GITHUB_APP_* isn't configured. */
export function githubApp(): GithubApp | null {
  if (app === undefined) {
    const config = loadGithubAppConfig();
    app = config ? createGithubApp(config) : null;
  }
  return app;
}

export const callbackUrl = () => `${process.env.BETTER_AUTH_URL}/api/github/callback`;

/** Replace the stored repo list of an installation with what GitHub reports now. */
export async function syncRepositories(gh: GithubApp, installationId: number) {
  const repos = await gh.installationRepos(installationId);
  const now = new Date();
  await prisma.$transaction([
    prisma.githubRepository.deleteMany({ where: { installationId, id: { notIn: repos.map((r) => r.id) } } }),
    ...repos.map((r) => {
      const data = { installationId, fullName: r.full_name, private: r.private, defaultBranch: r.default_branch, htmlUrl: r.html_url, syncedAt: now };
      return prisma.githubRepository.upsert({ where: { id: r.id }, create: { id: r.id, ...data }, update: data });
    }),
  ]);
  return repos.length;
}
