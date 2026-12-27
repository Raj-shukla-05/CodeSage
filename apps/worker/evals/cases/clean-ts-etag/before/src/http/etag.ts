import { createHash } from 'node:crypto';

export function etagFor(body: string): string {
  return `"${createHash('sha1').update(body).digest('hex')}"`;
}
