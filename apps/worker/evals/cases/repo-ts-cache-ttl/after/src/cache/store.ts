import { redis } from '../redis';

export async function recall<T>(key: string): Promise<T | null> {
  const text = await redis.get(key);
  return text === null ? null : (JSON.parse(text) as T);
}

export async function remember(key: string, value: unknown, keepFor: number): Promise<void> {
  await redis.set(key, JSON.stringify(value), 'EX', keepFor);
}
