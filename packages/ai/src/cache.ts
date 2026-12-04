import { createHash } from 'node:crypto';

/** Small in-process LRU cache. Will move to Redis once there is more than one server process. */
export class LruCache<V> {
  private map = new Map<string, V>();

  constructor(private readonly limit = 100) {}

  get(key: string): V | undefined {
    const value = this.map.get(key);
    if (value !== undefined) {
      // Refresh recency.
      this.map.delete(key);
      this.map.set(key, value);
    }
    return value;
  }

  set(key: string, value: V): void {
    if (this.map.has(key)) this.map.delete(key);
    else if (this.map.size >= this.limit) {
      const oldest = this.map.keys().next().value;
      if (oldest !== undefined) this.map.delete(oldest);
    }
    this.map.set(key, value);
  }

  get size(): number {
    return this.map.size;
  }
}

/** `variant` separates results produced under different review preferences. */
export function reviewCacheKey(code: string, language: string, variant = 'default'): string {
  const base = `${language.trim().toLowerCase()}:${code.trim()}`;
  return createHash('sha256').update(variant === 'default' ? base : `${variant}\n${base}`).digest('hex');
}
