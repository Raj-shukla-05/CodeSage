import { Redis, type RedisOptions } from 'ioredis';

export const redisUrl = () => process.env.REDIS_URL || 'redis://localhost:6379';

/**
 * New Redis connection. BullMQ needs `maxRetriesPerRequest: null` so blocking
 * commands wait for Redis to come back instead of failing.
 */
export function createRedis(opts: RedisOptions = {}): Redis {
  return new Redis(redisUrl(), { maxRetriesPerRequest: null, ...opts });
}
