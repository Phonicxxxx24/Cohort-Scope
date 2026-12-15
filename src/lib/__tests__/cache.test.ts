import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedFetch, clearCache, getCacheStats } from '@/lib/cache';

describe('Global TTL + SWR cache with promise coalescing', () => {
  beforeEach(() => {
    clearCache();
  });

  it('coalesces concurrent in-flight misses into a single fetcher call', async () => {
    let calls = 0;
    let resolveFetch!: (val: string) => void;
    const gate = new Promise<string>((resolve) => {
      resolveFetch = resolve;
    });

    const fetcher = vi.fn(() => {
      calls += 1;
      return gate;
    });

    const p1 = cachedFetch('coalesce-key', fetcher, { ttlMs: 10_000 });
    const p2 = cachedFetch('coalesce-key', fetcher, { ttlMs: 10_000 });
    const p3 = cachedFetch('coalesce-key', fetcher, { ttlMs: 10_000 });

    expect(calls).toBe(1);
    expect(getCacheStats().inFlight).toBe(1);

    resolveFetch('live-payload');
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

    expect(r1.value).toBe('live-payload');
    expect(r2.value).toBe('live-payload');
    expect(r3.value).toBe('live-payload');
    expect(getCacheStats().inFlight).toBe(0);
    expect(getCacheStats().entries).toBe(1);
  });

  it('returns HIT while fresh, STALE within SWR window while revalidating, and MISS after expiry', async () => {
    let now = 1_000;
    let version = 0;
    const fetcher = vi.fn(async () => {
      version += 1;
      return `v${version}`;
    });

    const first = await cachedFetch('swr-key', fetcher, {
      ttlMs: 500,
      staleWhileRevalidateMs: 500,
      now: () => now,
    });
    expect(first.cacheStatus).toBe('MISS');
    expect(first.value).toBe('v1');

    now = 1_300; // < 1500 (fresh)
    const hit = await cachedFetch('swr-key', fetcher, {
      ttlMs: 500,
      staleWhileRevalidateMs: 500,
      now: () => now,
    });
    expect(hit.cacheStatus).toBe('HIT');
    expect(hit.value).toBe('v1');
    expect(fetcher).toHaveBeenCalledTimes(1);

    now = 1_700; // between 1500 and 2000 (stale)
    const stale = await cachedFetch('swr-key', fetcher, {
      ttlMs: 500,
      staleWhileRevalidateMs: 500,
      now: () => now,
    });
    expect(stale.cacheStatus).toBe('STALE');
    expect(stale.value).toBe('v1');

    // Allow microtask background revalidation to finish
    await new Promise((r) => setTimeout(r, 10));
    expect(fetcher).toHaveBeenCalledTimes(2);

    const refreshed = await cachedFetch('swr-key', fetcher, {
      ttlMs: 500,
      staleWhileRevalidateMs: 500,
      now: () => now,
    });
    expect(refreshed.cacheStatus).toBe('HIT');
    expect(refreshed.value).toBe('v2');
  });

  it('respects shouldCache=false so failed responses are not cached', async () => {
    const fetcher = vi
      .fn<() => Promise<{ ok: boolean; value: number }>>()
      .mockResolvedValueOnce({ ok: false, value: 0 })
      .mockResolvedValueOnce({ ok: true, value: 42 });

    const r1 = await cachedFetch('err-key', fetcher, {
      ttlMs: 60_000,
      shouldCache: (v) => v.ok,
    });
    expect(r1.value.ok).toBe(false);
    expect(getCacheStats().entries).toBe(0);

    const r2 = await cachedFetch('err-key', fetcher, {
      ttlMs: 60_000,
      shouldCache: (v) => v.ok,
    });
    expect(r2.value.ok).toBe(true);
    expect(r2.value.value).toBe(42);
    expect(getCacheStats().entries).toBe(1);
  });
});
