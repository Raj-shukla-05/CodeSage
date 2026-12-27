import { config } from '../config';
import { db } from '../db';
import { parseDuration } from '../lib/duration';
import { withRetry } from '../lib/retry';

export async function deleteExpiredSessions(): Promise<number> {
  const { count } = await withRetry(() => db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }));
  return count;
}

/** Exports are kept for config.keepExports, for example "30d". */
export async function deleteOldExports(): Promise<number> {
  const cutoff = new Date(Date.now() - parseDuration(config.keepExports) * 1000);
  const { count } = await withRetry(() => db.export.deleteMany({ where: { createdAt: { lt: cutoff } } }));
  return count;
}
