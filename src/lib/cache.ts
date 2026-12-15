export const CACHE_TTL_MS = {
  POOLS_GLOBAL: 60_000,
  POOL_DETAIL: 180_000,
  CATEGORIES_RWA: 300_000,
  SOLANA_RPC: 60_000,
} as const;

const MAX_CACHE_ENTRIES = 1_000;

export interface CacheEntry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
  staleUntil: number;
}

export interface CacheResult<T> {
  value: T;
  cacheStatus: 'HIT' | 'STALE' | 'MISS';
  fetchedAt: number;
}

export interface CacheOptions<T> {
  ttlMs: number;
  staleWhileRevalidateMs?: number;
  shouldCache?: (value: T) => boolean;
  now?: () => number;
}

interface GlobalCacheStore {
  entries: Map<string, CacheEntry<unknown>>;
  inFlight: Map<string, Promise<unknown>>;
}

declare global {
  var __cohortScopeCache: GlobalCacheStore | undefined;
}

function getCacheStore(): GlobalCacheStore {
  if (!globalThis.__cohortScopeCache) {
    globalThis.__cohortScopeCache = {
      entries: new Map<string, CacheEntry<unknown>>(),
      inFlight: new Map<string, Promise<unknown>>(),
    };
  }
  return globalThis.__cohortScopeCache;
}

function evictIfNeeded(store: GlobalCacheStore): void {
  while (store.entries.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.entries.keys().next().value;
    if (oldestKey === undefined) break;
    store.entries.delete(oldestKey);
  }
}

function runCoalescedFetch<T>(
  store: GlobalCacheStore,
  key: string,
  fetcher: () => Promise<T>,
  options: Required<Pick<CacheOptions<T>, 'ttlMs' | 'staleWhileRevalidateMs'>> & {
    shouldCache: (value: T) => boolean;
    now: () => number;
  },
): Promise<T> {
  const existingInFlight = store.inFlight.get(key) as Promise<T> | undefined;
  if (existingInFlight) {
    return existingInFlight;
  }

  const promise = (async () => {
    const value = await fetcher();
    if (options.shouldCache(value)) {
      const timestamp = options.now();
      evictIfNeeded(store);
      store.entries.set(key, {
        value,
        fetchedAt: timestamp,
        expiresAt: timestamp + options.ttlMs,
        staleUntil: timestamp + options.ttlMs + options.staleWhileRevalidateMs,
      });
    }
    return value;
  })().finally(() => {
    store.inFlight.delete(key);
  });

  store.inFlight.set(key, promise);
  return promise;
}

/**
 * Retrieves a value from the global in-memory TTL + stale-while-revalidate cache
 * with in-flight promise coalescing for concurrent misses or revalidations.
 */
export async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: CacheOptions<T>,
): Promise<CacheResult<T>> {
  const store = getCacheStore();
  const nowFn = options.now ?? Date.now;
  const currentTime = nowFn();
  const swrMs = options.staleWhileRevalidateMs ?? options.ttlMs;
  const shouldCache = options.shouldCache ?? (() => true);

  const existing = store.entries.get(key) as CacheEntry<T> | undefined;
  if (existing) {
    if (currentTime < existing.expiresAt) {
      return {
        value: existing.value,
        cacheStatus: 'HIT',
        fetchedAt: existing.fetchedAt,
      };
    }

    if (currentTime < existing.staleUntil) {
      // Trigger background revalidation without unhandled rejections.
      void runCoalescedFetch(store, key, fetcher, {
        ttlMs: options.ttlMs,
        staleWhileRevalidateMs: swrMs,
        shouldCache,
        now: nowFn,
      }).catch(() => undefined);

      return {
        value: existing.value,
        cacheStatus: 'STALE',
        fetchedAt: existing.fetchedAt,
      };
    }

    store.entries.delete(key);
  }

  const value = await runCoalescedFetch(store, key, fetcher, {
    ttlMs: options.ttlMs,
    staleWhileRevalidateMs: swrMs,
    shouldCache,
    now: nowFn,
  });

  const saved = store.entries.get(key) as CacheEntry<T> | undefined;
  return {
    value,
    cacheStatus: 'MISS',
    fetchedAt: saved?.fetchedAt ?? nowFn(),
  };
}

export function getCacheStats(): { entries: number; inFlight: number } {
  const store = getCacheStore();
  return {
    entries: store.entries.size,
    inFlight: store.inFlight.size,
  };
}

export function deleteCacheKey(key: string): boolean {
  const store = getCacheStore();
  return store.entries.delete(key);
}

export function clearCache(): void {
  const store = getCacheStore();
  store.entries.clear();
  store.inFlight.clear();
}
