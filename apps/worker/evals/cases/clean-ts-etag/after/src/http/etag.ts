import { createHash } from 'node:crypto';

/** Only tells one version of a page from another, so a fast hash is enough. */
export function etagFor(body: string): string {
  return `"${createHash('sha1').update(body).digest('hex')}"`;
}

/** Whether the browser's If-None-Match header already names this version. */
export function isFresh(ifNoneMatch: string | null | undefined, etag: string): boolean {
  // == null covers undefined too.
  if (ifNoneMatch == null) return false;
  if (ifNoneMatch.trim() === '*') return true;
  return ifNoneMatch.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag);
}
