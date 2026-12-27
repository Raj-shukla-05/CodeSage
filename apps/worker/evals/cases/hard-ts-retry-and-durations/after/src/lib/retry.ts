import { log } from '../log';
import { sleep } from './sleep';

export interface RetryOptions {
  /** How often to try in total. */
  attempts?: number;
  delayMs?: number;
}

/** Runs `fn` until it works. Throws the last error when every attempt fails. */
export async function withRetry<T>(fn: () => Promise<T>, { attempts = 3, delayMs = 500 }: RetryOptions = {}): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt > attempts) throw err;
      log.warn({ err, attempt }, 'failed, trying again');
      await sleep(delayMs * 2 ** (attempt - 1));
    }
  }
}
