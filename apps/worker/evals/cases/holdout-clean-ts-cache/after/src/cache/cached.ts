import { log } from '../log';
import { redis } from '../redis';
import { TTL, type Kind } from './ttl';

/** Requests in progress, so the same value isn't loaded twice at the same time. */
const loading = new Map<string, Promise<unknown>>();

/** Reads a value from Redis, or loads and saves it. Redis being down never fails the request. */
export async function cached<T>(kind: Kind, id: string, load: () => Promise<T>): Promise<T> {
  const key = `${kind}:${id}`;
  const saved = await redis.get(key).catch((err: unknown) => {
    log.warn({ err, key }, 'cache not readable');
    return null;
  });
  if (saved !== null) return JSON.parse(saved) as T;

  const running = loading.get(key);
  if (running) return running as Promise<T>;

  const started = load().finally(() => loading.delete(key));
  loading.set(key, started);
  const value = await started;
  // EX takes seconds.
  await redis.set(key, JSON.stringify(value), 'EX', TTL[kind]).catch((err: unknown) => log.warn({ err, key }, 'cache not writable'));
  return value;
}
