import type { RelatedCode } from '@codesage/ai';
import type { GithubPrFile } from '@codesage/github';
import type { ChangedFile } from '../code/related';
import { isSettings } from '../code/mentions';
import { languageOf } from '../code/parser';
import { inThread } from './thread';

export interface AnalyseInput {
  /** The repository at the commit under review, as GitHub packs it. */
  archive: Uint8Array;
  changed: ChangedFile[];
  changedPaths: string[];
  /** Patterns from .codesage.yml. */
  ignore: string[];
}
export type AnalyseArchive = (input: AnalyseInput) => Promise<RelatedCode[]>;

const TIMEOUT_MS = 30_000;
export const analyseArchive: AnalyseArchive = (input) => inThread(new URL('./relatedThread.ts', import.meta.url), 'reading the repository', input, TIMEOUT_MS);

export interface RelatedInput {
  /** The files that get a review. */
  files: GithubPrFile[];
  changedPaths: string[];
  ignore: string[];
  isPrivate: () => Promise<boolean>;
  /** Null when the repository is too large. */
  download: () => Promise<Uint8Array | null>;
  analyse: AnalyseArchive;
  onError: (err: unknown) => void;
}

/**
 * Code from files the pull request doesn't change, but that uses what it changes or is used by it.
 * Kept in memory for this one review only. Never throws: without it the review goes ahead and says so.
 */
export async function readRelated({ files, changedPaths, ignore, isPrivate, download, analyse, onError }: RelatedInput): Promise<{ related: RelatedCode[]; notes: string[] }> {
  const changed = files.filter((f) => f.patch && (languageOf(f.filename) || isSettings(f.filename))).map((f) => ({ path: f.filename, patch: f.patch!, isNew: f.status === 'added' }));
  const without = (why: string) => ({ related: [], notes: [`Files outside this pull request were not read: ${why}`] });
  if (!changed.length) return { related: [], notes: [] };
  try {
    // More code than the diff would go to the AI, so for now only code that everybody can read.
    if (await isPrivate()) return without('this repository is private');
    const archive = await download();
    if (!archive) return without('the repository is too large');
    const related = await analyse({ archive, changed, changedPaths, ignore });
    if (!related.length) return { related, notes: [] };
    const paths = [...new Set(related.map((r) => r.path))];
    const listed = paths.slice(0, 5).map((p) => `\`${p}\``).join(', ');
    return { related, notes: [`Also read related code in ${listed}${paths.length > 5 ? ` and ${paths.length - 5} more files` : ''}`] };
  } catch (err) {
    onError(err);
    return without('it did not work this time');
  }
}
