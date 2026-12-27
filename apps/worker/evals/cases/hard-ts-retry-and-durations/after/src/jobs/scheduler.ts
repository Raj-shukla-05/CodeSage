import { config } from '../config';
import { parseDuration } from '../lib/duration';
import { log } from '../log';
import { deleteExpiredSessions, deleteOldExports } from './cleanup';

let timer: NodeJS.Timeout | null = null;

async function runCleanup(): Promise<void> {
  try {
    const sessions = await deleteExpiredSessions();
    const exports = await deleteOldExports();
    log.info({ sessions, exports }, 'cleanup finished');
  } catch (err) {
    log.error({ err }, 'cleanup failed');
  }
}

/** Runs the cleanup every config.cleanupEvery, for example "15m". */
export function startScheduler(): void {
  if (timer) return;
  timer = setInterval(() => void runCleanup(), parseDuration(config.cleanupEvery));
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
