import 'server-only';

import { createClient } from 'redis';

export type CacheStore = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  expire(key: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
  mGet(keys: string[]): Promise<Array<string | null>>;
  setIfMissing(key: string, value: string): Promise<void>;
  increment(key: string): Promise<number>;
};

type RedisClient = ReturnType<typeof createClient>;

type RedisGlobal = {
  client?: RedisClient;
  connectPromise?: Promise<RedisClient | null>;
  disabledUntil?: number;
  lastWarningAt?: number;
};

const redisGlobal = globalThis as typeof globalThis & {
  __aturCuanRedis?: RedisGlobal;
};

const state = (redisGlobal.__aturCuanRedis ??= {});
const CIRCUIT_BREAKER_MS = 30_000;
const WARNING_INTERVAL_MS = 60_000;

function cacheEnabled(force = false) {
  return Boolean(process.env.REDIS_URL) && (force || process.env.CACHE_ENABLED === 'true');
}

function operationTimeoutMs() {
  const configured = Number(process.env.CACHE_OPERATION_TIMEOUT_MS || 250);
  return Number.isFinite(configured) && configured >= 50
    ? Math.min(configured, 2_000)
    : 250;
}

function connectTimeoutMs() {
  const configured = Number(process.env.CACHE_CONNECT_TIMEOUT_MS || 500);
  return Number.isFinite(configured) && configured >= 100
    ? Math.min(configured, 5_000)
    : 500;
}

function warnCacheFailure(operation: string, error: unknown) {
  const now = Date.now();
  if (now - (state.lastWarningAt || 0) < WARNING_INTERVAL_MS) return;
  state.lastWarningAt = now;
  console.warn(
    JSON.stringify({
      event: 'cache_error',
      operation,
      message: error instanceof Error ? error.message : 'Unknown cache error',
    })
  );
}

function openCircuit(operation: string, error: unknown) {
  state.disabledUntil = Date.now() + CIRCUIT_BREAKER_MS;
  warnCacheFailure(operation, error);
}

async function withTimeout<T>(promise: Promise<T>, operation: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Cache ${operation} timed out`)),
          operationTimeoutMs()
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function redisClient(force = false): Promise<RedisClient | null> {
  if (!cacheEnabled(force)) return null;
  if ((state.disabledUntil || 0) > Date.now()) return null;
  if (state.client?.isReady) return state.client;
  if (state.connectPromise) return state.connectPromise;

  const url = process.env.REDIS_URL;
  if (!url) return null;

  const client =
    state.client ||
    createClient({
      url,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: connectTimeoutMs(),
        reconnectStrategy(retries) {
          if (retries >= 3) return new Error('Cache reconnect limit reached');
          return Math.min(100 * 2 ** retries, 1_000);
        },
      },
    });

  if (!state.client) {
    client.on('error', (error) => openCircuit('connection', error));
    state.client = client;
  }

  state.connectPromise = withTimeout(client.connect(), 'connect')
    .then(() => {
      state.disabledUntil = 0;
      return client;
    })
    .catch((error) => {
      openCircuit('connect', error);
      return null;
    })
    .finally(() => {
      state.connectPromise = undefined;
    });

  return state.connectPromise;
}

async function run<T>(
  operation: string,
  callback: (client: RedisClient) => Promise<T>
): Promise<T> {
  // The store is only exposed after the caller has opted in; force keeps
  // operations working for the rate limiter when CACHE_ENABLED=false.
  const client = await redisClient(true);
  if (!client) throw new Error('Cache unavailable');
  try {
    return await withTimeout(callback(client), operation);
  } catch (error) {
    openCircuit(operation, error);
    throw error;
  }
}

const redisStore: CacheStore = {
  get: (key) => run('get', (client) => client.get(key)),
  async set(key, value, ttlSeconds) {
    await run('set', (client) => client.set(key, value, { EX: ttlSeconds }));
  },
  async expire(key, ttlSeconds) {
    await run('expire', (client) => client.expire(key, ttlSeconds));
  },
  async delete(key) {
    await run('delete', (client) => client.del(key));
  },
  mGet: (keys) => run('mget', (client) => client.mGet(keys)),
  async setIfMissing(key, value) {
    await run('set-if-missing', (client) => client.set(key, value, { NX: true }));
  },
  increment: (key) => run('increment', (client) => client.incr(key)),
};

export async function getCacheStore(): Promise<CacheStore | null> {
  if (!cacheEnabled()) return null;
  const client = await redisClient();
  return client ? redisStore : null;
}

/** Shared Redis access for security controls even when application caching is disabled. */
export async function getRateLimitStore(): Promise<CacheStore | null> {
  if (process.env.NODE_ENV !== 'production' && process.env.RATE_LIMIT_REDIS_ENABLED !== 'true') {
    return null;
  }
  const client = await redisClient(true);
  return client ? redisStore : null;
}

export function isCacheConfigured() {
  return cacheEnabled();
}

