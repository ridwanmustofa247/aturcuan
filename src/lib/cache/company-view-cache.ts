import 'server-only';

import { createHash } from 'node:crypto';
import { getCacheStore, type CacheStore } from './redis-store';

export type CacheResource =
  | 'dashboard'
  | 'reports'
  | 'accounts'
  | 'budget'
  | 'capabilities'
  | 'transactions'
  | 'debts'
  | 'invoices'
  | 'payroll'
  | 'inventory'
  | 'inventory-movements'
  | 'marketplace-overview'
  | 'landing-page';

export type CacheDependency =
  | 'company-data'
  | 'company-subscription'
  | 'global-plan-config'
  | 'invoice-data'
  | 'payroll-data'
  | 'inventory-data'
  | 'marketplace-data';

export type CachedCompanyViewOptions = {
  companyId: string;
  resource: CacheResource;
  params?: unknown;
  dependencies?: CacheDependency[];
  ttlSeconds?: number;
};

type CacheLogger = (event: {
  event: 'cache_hit' | 'cache_miss' | 'cache_bypass' | 'cache_invalidation';
  resource?: CacheResource;
  durationMs?: number;
  dependency?: CacheDependency;
}) => void;

type ViewCacheOptions = {
  store: () => Promise<CacheStore | null>;
  prefix: () => string;
  ttlSeconds: () => number;
  debug: () => boolean;
  random: () => number;
  logger: CacheLogger;
};

const MAX_CACHE_BYTES = 1_000_000;
const inFlight = new Map<string, Promise<unknown>>();

function canonicalize(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonicalize(entry)])
    );
  }
  return value;
}

function parameterHash(value: unknown) {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(value ?? null)))
    .digest('hex')
    .slice(0, 24);
}

function safePrefix() {
  const configured = process.env.CACHE_PREFIX?.trim() || 'aturcuan';
  const environment = process.env.NODE_ENV || 'development';
  return `${configured}:${environment}:v1`;
}

function configuredTtl() {
  const value = Number(process.env.CACHE_TTL_SECONDS || 30);
  if (!Number.isFinite(value)) return 30;
  return Math.max(5, Math.min(Math.floor(value), 30));
}

function logCacheEvent(event: Parameters<CacheLogger>[0]) {
  if (process.env.CACHE_DEBUG !== 'true' && event.event !== 'cache_invalidation') return;
  console.info(JSON.stringify(event));
}

function revisionKey(prefix: string, companyId: string, dependency: CacheDependency) {
  if (dependency === 'global-plan-config') {
    return `${prefix}:revision:global-plan-config`;
  }
  return `${prefix}:revision:company:${companyId}:${dependency}`;
}

export function createCompanyViewCache(overrides: Partial<ViewCacheOptions> = {}) {
  const options: ViewCacheOptions = {
    store: getCacheStore,
    prefix: safePrefix,
    ttlSeconds: configuredTtl,
    debug: () => process.env.CACHE_DEBUG === 'true',
    random: Math.random,
    logger: logCacheEvent,
    ...overrides,
  };

  async function revisions(
    store: CacheStore,
    companyId: string,
    dependencies: CacheDependency[]
  ) {
    const keys = dependencies.map((dependency) =>
      revisionKey(options.prefix(), companyId, dependency)
    );
    let values = await store.mGet(keys);
    const missing = keys.filter((_, index) => values[index] === null);
    if (missing.length) {
      await Promise.all(missing.map((key) => store.setIfMissing(key, '1')));
      values = await store.mGet(keys);
    }
    return values.map((value) => value || '1');
  }

  async function getOrLoad<T>(
    cacheOptions: CachedCompanyViewOptions,
    loader: () => Promise<T>
  ): Promise<T> {
    const startedAt = Date.now();
    let store: CacheStore | null;
    try {
      store = await options.store();
    } catch {
      store = null;
    }
    if (!store) {
      if (options.debug()) {
        options.logger({ event: 'cache_bypass', resource: cacheOptions.resource });
      }
      return loader();
    }

    const dependencies = cacheOptions.dependencies?.length
      ? cacheOptions.dependencies
      : (['company-data'] satisfies CacheDependency[]);

    let key: string;
    try {
      const dependencyRevisions = await revisions(
        store,
        cacheOptions.companyId,
        dependencies
      );
      key = [
        options.prefix(),
        'company',
        cacheOptions.companyId,
        cacheOptions.resource,
        dependencies
          .map((dependency, index) => `${dependency}-${dependencyRevisions[index]}`)
          .join('.'),
        parameterHash(cacheOptions.params),
      ].join(':');

      const cached = await store.get(key);
      if (cached !== null) {
        try {
          const value = JSON.parse(cached) as T;
          options.logger({
            event: 'cache_hit',
            resource: cacheOptions.resource,
            durationMs: Date.now() - startedAt,
          });
          return value;
        } catch {
          await store.delete(key).catch(() => undefined);
        }
      }
    } catch {
      if (options.debug()) {
        options.logger({ event: 'cache_bypass', resource: cacheOptions.resource });
      }
      return loader();
    }

    const existing = inFlight.get(key);
    if (existing) return existing as Promise<T>;

    const loadPromise = (async () => {
      const value = await loader();
      options.logger({
        event: 'cache_miss',
        resource: cacheOptions.resource,
        durationMs: Date.now() - startedAt,
      });
      try {
        const serialized = JSON.stringify(value);
        if (Buffer.byteLength(serialized, 'utf8') <= MAX_CACHE_BYTES) {
          const resourceMaxTtl =
            cacheOptions.resource === 'landing-page' ? 300 : 30;
          const maxTtl = Math.min(
            cacheOptions.ttlSeconds ?? options.ttlSeconds(),
            resourceMaxTtl
          );
          const ttl = Math.max(5, Math.floor(maxTtl * (0.9 + options.random() * 0.1)));
          await store.set(key, serialized, ttl);
        }
      } catch {
        // Cache writes are best-effort. The database result is still authoritative.
      }
      return value;
    })();

    inFlight.set(key, loadPromise);
    try {
      return await loadPromise;
    } finally {
      inFlight.delete(key);
    }
  }

  async function invalidate(companyId: string, dependency: CacheDependency) {
    let store: CacheStore | null;
    try {
      store = await options.store();
      if (!store) return;
      await store.increment(revisionKey(options.prefix(), companyId, dependency));
      options.logger({ event: 'cache_invalidation', dependency });
    } catch {
      // Mutations must not fail because the optional cache is unavailable.
    }
  }

  return {
    getOrLoad,
    invalidateCompanyData: (companyId: string) =>
      invalidate(companyId, 'company-data'),
    invalidateCompanyDependencies: (
      companyId: string,
      dependencies: CacheDependency[]
    ) =>
      Promise.all(
        [...new Set(dependencies)].map((dependency) =>
          invalidate(companyId, dependency)
        )
      ).then(() => undefined),
    invalidateCompanySubscription: (companyIds: string[]) =>
      Promise.all(
        [...new Set(companyIds)].map((companyId) =>
          invalidate(companyId, 'company-subscription')
        )
      ).then(() => undefined),
    invalidateGlobalPlanConfig: () =>
      invalidate('global', 'global-plan-config'),
  };
}

const companyViewCache = createCompanyViewCache();

export const getCachedCompanyView = companyViewCache.getOrLoad;
export const invalidateCompanyData = companyViewCache.invalidateCompanyData;
export const invalidateCompanyDependencies =
  companyViewCache.invalidateCompanyDependencies;
export const invalidateCompanySubscription =
  companyViewCache.invalidateCompanySubscription;
export const invalidateGlobalPlanConfig =
  companyViewCache.invalidateGlobalPlanConfig;
