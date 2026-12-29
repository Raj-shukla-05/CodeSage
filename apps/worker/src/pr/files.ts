import type { GithubPrFile } from '@codesage/github';

export type SkipReason = 'deleted' | 'no_diff' | 'lockfile' | 'generated' | 'binary_or_asset' | 'too_large' | 'over_limit' | 'ignored';

export interface FileSelection {
  review: GithubPrFile[];
  skipped: { filename: string; reason: SkipReason }[];
}

const LOCKFILES = new Set([
  'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'npm-shrinkwrap.json',
  'Cargo.lock', 'poetry.lock', 'Pipfile.lock', 'uv.lock', 'Gemfile.lock', 'composer.lock', 'go.sum', 'mix.lock', 'pubspec.lock',
]);
const GENERATED = /(^|\/)(dist|build|out|vendor|node_modules|\.next|coverage|__generated__|generated)\/|\.min\.(js|css)$|\.map$|\.snap$|\.lock$/i;
export const isGenerated = (path: string) => GENERATED.test(path);
const ASSET = /\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|tar|woff2?|ttf|eot|mp4|mp3|wav|exe|dll|so|bin|jar)$/i;

export interface SelectOptions {
  maxFiles?: number;
  /** One file's patch above this is skipped (usually generated or a bulk change). */
  maxPatchChars?: number;
  /** Total patch size sent to the AI. */
  maxTotalChars?: number;
  /** Paths the repository asked to leave out (.codesage.yml). */
  isIgnored?: (path: string) => boolean;
  /** Files that get a place first when there are too many. */
  isUrgent?: (path: string) => boolean;
}

/** Decides which changed files are worth sending to the AI. */
export function selectFiles(files: GithubPrFile[], opts: SelectOptions = {}): FileSelection {
  const maxFiles = opts.maxFiles ?? 30;
  const maxPatch = opts.maxPatchChars ?? 40_000;
  const maxTotal = opts.maxTotalChars ?? 150_000;
  const review: GithubPrFile[] = [];
  const skipped: FileSelection['skipped'] = [];
  let total = 0;

  const { isUrgent } = opts;
  const ordered = isUrgent ? [...files].sort((a, b) => Number(isUrgent(b.filename)) - Number(isUrgent(a.filename))) : files;
  for (const f of ordered) {
    const base = f.filename.split('/').pop() ?? f.filename;
    let reason: SkipReason | null = null;
    if (f.status === 'removed') reason = 'deleted';
    else if (opts.isIgnored?.(f.filename)) reason = 'ignored';
    else if (LOCKFILES.has(base)) reason = 'lockfile';
    else if (ASSET.test(f.filename)) reason = 'binary_or_asset';
    else if (GENERATED.test(f.filename)) reason = 'generated';
    else if (!f.patch) reason = 'no_diff';
    else if (f.patch.length > maxPatch) reason = 'too_large';
    else if (review.length >= maxFiles || total + f.patch.length > maxTotal) reason = 'over_limit';

    if (reason) skipped.push({ filename: f.filename, reason });
    else {
      review.push(f);
      total += f.patch!.length;
    }
  }
  return { review, skipped };
}
