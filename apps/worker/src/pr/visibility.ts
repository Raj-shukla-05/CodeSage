import type { Logger } from '@codesage/logger';

/**
 * Whether code must be kept away from free AI models. Our record of a repository's
 * visibility can be out of date, so a public one is looked up on GitHub first.
 * If GitHub doesn't answer, it counts as private: the work goes on without free models.
 */
export async function isPrivateCode(storedPrivate: boolean, askGithub: () => Promise<boolean>, log: Logger): Promise<boolean> {
  if (storedPrivate) return true;
  try {
    return await askGithub();
  } catch (err) {
    log.warn({ err: err instanceof Error ? err.message : String(err) }, 'could not check whether the repository is public, treating it as private');
    return true;
  }
}
