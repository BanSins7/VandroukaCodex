interface CacheEntry<T> {
  data: T;
  ts: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const DEFAULT_TTL = 12 * 60 * 60 * 1000; // 12 hours

export function getCacheKey(params: Record<string, string | undefined>): string {
  const keys = Object.keys(params).sort();
  return keys.map((k) => `${k}=${params[k] ?? ""}`).join("|");
}

export function setCache<T>(key: string, data: T, ttlMs?: number): void {
  cache.set(key, { data, ts: Date.now() });
}

export function getFromCache<T>(key: string, ttlMs?: number): T | null {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  const ttl = ttlMs ?? DEFAULT_TTL;
  if (Date.now() - entry.ts > ttl) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    cache.clear();
  } else {
    for (const key of cache.keys()) {
      if (key.startsWith(prefix)) cache.delete(key);
    }
  }
}

export function getCacheStats(): { size: number } {
  return { size: cache.size };
}
