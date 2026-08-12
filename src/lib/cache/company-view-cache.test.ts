import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  createCompanyViewCache,
  type CachedCompanyViewOptions,
} from './company-view-cache';
import type { CacheStore } from './redis-store';

class MemoryCacheStore implements CacheStore {
  readonly values = new Map<string, string>();
  readonly writes: Array<{ key: string; ttlSeconds: number }> = [];

  async get(key: string) {
    return this.values.get(key) ?? null;
  }

  async set(key: string, value: string, ttlSeconds: number) {
    this.values.set(key, value);
    this.writes.push({ key, ttlSeconds });
  }

  async delete(key: string) {
    this.values.delete(key);
  }

  async expire(_key: string, _ttlSeconds: number) {
    // Expiration is not needed for this deterministic in-memory test double.
  }

  async mGet(keys: string[]) {
    return keys.map((key) => this.values.get(key) ?? null);
  }

  async setIfMissing(key: string, value: string) {
    if (!this.values.has(key)) this.values.set(key, value);
  }

  async increment(key: string) {
    const next = Number(this.values.get(key) || 0) + 1;
    this.values.set(key, String(next));
    return next;
  }
}

const dashboardOptions = (
  companyId: string,
  params: unknown = { period: '2026-07' }
): CachedCompanyViewOptions => ({
  companyId,
  resource: 'dashboard',
  params,
  dependencies: ['company-data'],
});

const invoiceOptions = (companyId: string): CachedCompanyViewOptions => ({
  companyId,
  resource: 'invoices',
  dependencies: ['invoice-data'],
});

function testCache(store: CacheStore | null, suffix: string) {
  return createCompanyViewCache({
    store: async () => store,
    prefix: () => `test:${suffix}`,
    ttlSeconds: () => 30,
    debug: () => false,
    random: () => 1,
    logger: () => undefined,
  });
}

describe('company view cache', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads once and serves the next identical request from cache', async () => {
    const store = new MemoryCacheStore();
    const cache = testCache(store, 'hit');
    const loader = vi.fn(async () => ({ totalIncome: 42 }));

    await expect(cache.getOrLoad(dashboardOptions('company-a'), loader)).resolves.toEqual({
      totalIncome: 42,
    });
    await expect(cache.getOrLoad(dashboardOptions('company-a'), loader)).resolves.toEqual({
      totalIncome: 42,
    });

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('uses a deterministic parameter hash regardless of object key order', async () => {
    const store = new MemoryCacheStore();
    const cache = testCache(store, 'canonical');
    const loader = vi.fn(async () => ({ ok: true }));

    await cache.getOrLoad(
      dashboardOptions('company-a', { end: '2026-07-31', start: '2026-07-01' }),
      loader
    );
    await cache.getOrLoad(
      dashboardOptions('company-a', { start: '2026-07-01', end: '2026-07-31' }),
      loader
    );

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('isolates cached values between companies', async () => {
    const store = new MemoryCacheStore();
    const cache = testCache(store, 'tenant');

    await expect(
      cache.getOrLoad(dashboardOptions('company-a'), async () => 'A')
    ).resolves.toBe('A');
    await expect(
      cache.getOrLoad(dashboardOptions('company-b'), async () => 'B')
    ).resolves.toBe('B');
  });

  it('loads fresh data after company invalidation', async () => {
    const store = new MemoryCacheStore();
    const cache = testCache(store, 'invalidation');
    let version = 1;

    await expect(
      cache.getOrLoad(dashboardOptions('company-a'), async () => version)
    ).resolves.toBe(1);
    version = 2;
    await cache.invalidateCompanyData('company-a');
    await expect(
      cache.getOrLoad(dashboardOptions('company-a'), async () => version)
    ).resolves.toBe(2);
  });

  it('invalidates only the requested domain revision', async () => {
    const store = new MemoryCacheStore();
    const cache = testCache(store, 'domain-invalidation');
    const dashboardLoader = vi.fn(async () => 'dashboard');
    const invoiceLoader = vi.fn(async () => 'invoice');

    await cache.getOrLoad(dashboardOptions('company-a'), dashboardLoader);
    await cache.getOrLoad(invoiceOptions('company-a'), invoiceLoader);
    await cache.invalidateCompanyDependencies('company-a', ['invoice-data']);
    await cache.getOrLoad(dashboardOptions('company-a'), dashboardLoader);
    await cache.getOrLoad(invoiceOptions('company-a'), invoiceLoader);

    expect(dashboardLoader).toHaveBeenCalledTimes(1);
    expect(invoiceLoader).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent cache misses in one app process', async () => {
    const store = new MemoryCacheStore();
    const cache = testCache(store, 'dedupe');
    let release!: (value: { total: number }) => void;
    const pending = new Promise<{ total: number }>((resolve) => {
      release = resolve;
    });
    const loader = vi.fn(() => pending);

    const first = cache.getOrLoad(dashboardOptions('company-a'), loader);
    const second = cache.getOrLoad(dashboardOptions('company-a'), loader);
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
    release({ total: 100 });

    await expect(Promise.all([first, second])).resolves.toEqual([
      { total: 100 },
      { total: 100 },
    ]);
  });

  it('falls back to the loader when the optional store is unavailable', async () => {
    const cache = testCache(null, 'fallback');
    await expect(
      cache.getOrLoad(dashboardOptions('company-a'), async () => 'database')
    ).resolves.toBe('database');
  });

  it('never writes aggregate entries with a TTL above 30 seconds', async () => {
    const store = new MemoryCacheStore();
    const cache = testCache(store, 'ttl');

    await cache.getOrLoad(
      { ...dashboardOptions('company-a'), ttlSeconds: 600 },
      async () => ({ ok: true })
    );

    expect(store.writes).toHaveLength(1);
    expect(store.writes[0].ttlSeconds).toBe(30);
  });

  it('allows the public landing data to use a five-minute TTL', async () => {
    const store = new MemoryCacheStore();
    const cache = testCache(store, 'landing-ttl');

    await cache.getOrLoad(
      {
        companyId: 'global',
        resource: 'landing-page',
        dependencies: ['global-plan-config'],
        ttlSeconds: 300,
      },
      async () => ({ ok: true })
    );

    expect(store.writes).toHaveLength(1);
    expect(store.writes[0].ttlSeconds).toBe(300);
  });
});
