import { redis } from '../redis';
import { LOGIN_LIMIT } from './limits';

const keyFor = (accountId: string) => `login-failures:${accountId}`;

/** Counts a failed sign-in. The count disappears when the lock time is over. */
export async function recordFailure(accountId: string): Promise<void> {
  const key = keyFor(accountId);
  await redis.multi().incr(key).expire(key, LOGIN_LIMIT.lock).exec();
}

export async function isLocked(accountId: string): Promise<boolean> {
  const failures = Number((await redis.get(keyFor(accountId))) ?? 0);
  return failures >= LOGIN_LIMIT.max;
}

export async function clearFailures(accountId: string): Promise<void> {
  await redis.del(keyFor(accountId));
}
