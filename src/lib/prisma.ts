import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

/** Bump when adding models so HMR drops a stale PrismaClient. */
const PRISMA_SCHEMA_VERSION = 6;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaSchemaVersion?: number;
};

function createPrismaClient() {
  const adapter = new PrismaBetterSqlite3({
    url: 'file:./prisma/dev.db',
  });
  return new PrismaClient({ adapter });
}

function getPrismaClient() {
  const cached = globalForPrisma.prisma;
  const hasDeviceSession =
    typeof (cached as { deviceSession?: { findMany?: unknown } } | undefined)?.deviceSession
      ?.findMany === 'function';

  if (
    cached &&
    globalForPrisma.prismaSchemaVersion === PRISMA_SCHEMA_VERSION &&
    hasDeviceSession
  ) {
    return cached;
  }

  const client = createPrismaClient();
  if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = client;
    globalForPrisma.prismaSchemaVersion = PRISMA_SCHEMA_VERSION;
  }
  return client;
}

/**
 * Lazy proxy so callers always hit a client that matches the current schema,
 * even when Turbopack/HMR keeps an earlier module instance around.
 */
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
