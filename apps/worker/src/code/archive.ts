import { gunzipSync } from 'node:zlib';
import { languageOf } from './parser';
import type { RepoFiles } from './resolve';

const MAX_UNPACKED = 200 * 1024 * 1024;
const MAX_FILE = 300_000;
const MAX_FILES = 8_000;
const SETTINGS = /(^|\/)(package|[jt]sconfig[\w.-]*)\.json$/;

export interface ReadOptions {
  /** Generated code, and paths the repository wants left out. */
  skip: (path: string) => boolean;
  /** Files to read besides code. */
  also?: (path: string) => boolean;
}

/**
 * Reads the code files out of the .tar.gz GitHub makes of a repository. Nothing is
 * written to disk, so paths and links in it can do no harm. Throws when it is too large.
 */
export function readArchive(archive: Uint8Array, { skip, also }: ReadOptions): RepoFiles {
  const tar = gunzipSync(archive, { maxOutputLength: MAX_UNPACKED });
  const files: RepoFiles = new Map();
  const field = (at: number, length: number) => tar.toString('utf8', at, at + length).split('\0')[0]!;
  let longPath: string | null = null;
  /** Counted apart: a folder full of settings must not make a repository too large. */
  let others = 0;
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0; ) {
    const size = parseInt(field(at + 124, 12).trim() || '0', 8);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('the archive is damaged');
    const type = String.fromCharCode(tar[at + 156]!);
    const body = at + 512;
    const prefix = field(at + 345, 155);
    const path = longPath ?? (prefix ? `${prefix}/${field(at, 100)}` : field(at, 100));
    longPath = null;
    // Paths over 100 characters are in a header of their own, as "<length> path=<path>\n".
    if (type === 'x') longPath = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(tar.toString('utf8', body, body + size))?.[1] ?? null;
    else if ((type === '0' || type === '\0') && size <= MAX_FILE) {
      const inside = path.slice(path.indexOf('/') + 1);
      const isCode = languageOf(inside) || SETTINGS.test(inside);
      if ((isCode || (also?.(inside) && others < MAX_FILES)) && !skip(inside)) {
        if (!isCode) others++;
        else if (files.size - others >= MAX_FILES) throw new Error('the repository has too many files');
        files.set(inside, tar.toString('utf8', body, body + size));
      }
    }
    at = body + Math.ceil(size / 512) * 512;
  }
  return files;
}
