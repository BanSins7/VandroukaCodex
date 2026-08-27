type CacheEntry = {
  expiresAt: number;
  value: unknown;
};

const values = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
const MAX_ENTRIES = 512;

function prune(now: number) {
  for (const [key, entry] of values) {
    if (entry.expiresAt <= now) values.delete(key);
  }
  while (values.size >= MAX_ENTRIES) {
    const oldestKey = values.keys().next().value as string | undefined;
    if (!oldestKey) break;
    values.delete(oldestKey);
  }
}

export function cacheTtlMs(name: string, fallbackMs: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallbackMs;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return fallbackMs;
  return Math.min(Math.floor(parsed), 10 * 60_000);
}

export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  if (ttlMs <= 0) return loader();

  const now = Date.now();
  const existing = values.get(key);
  if (existing && existing.expiresAt > now) {
    return existing.value as T;
  }
  if (existing) values.delete(key);

  const pending = inFlight.get(key);
  if (pending) return pending as Promise<T>;

  const promise = (async () => {
    try {
      const value = await loader();
      prune(Date.now());
      values.set(key, { value, expiresAt: Date.now() + ttlMs });
      return value;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise as Promise<unknown>);
  return promise;
}
