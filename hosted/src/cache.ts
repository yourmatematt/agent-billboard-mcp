interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const memory = new Map<string, CacheEntry<unknown>>();

export function cacheGet<T>(key: string, now = Date.now()): T | undefined {
  const entry = memory.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= now) {
    memory.delete(key);
    return undefined;
  }
  return entry.value as T;
}

export function cacheSet<T>(key: string, value: T, ttlMs: number, now = Date.now()): void {
  memory.set(key, { value, expiresAt: now + ttlMs });
}

export function cacheClear(): void {
  memory.clear();
}
