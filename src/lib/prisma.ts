import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

/** Bump when adding models so HMR drops a stale PrismaClient. */
const PRISMA_SCHEMA_VERSION = 14;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaSchemaVersion?: number;
};

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

function getPrismaClient() {
  const cached = globalForPrisma.prisma;
  const hasWhatsAppAudit =
    typeof (
      cached as
        | { whatsAppProcessedMessage?: { findMany?: unknown } }
        | undefined
    )?.whatsAppProcessedMessage?.findMany === 'function';
  const hasMarketplace =
    typeof (
      cached as
        | { marketplaceConnection?: { findMany?: unknown } }
        | undefined
    )?.marketplaceConnection?.findMany === 'function';

  if (
    cached &&
    globalForPrisma.prismaSchemaVersion === PRISMA_SCHEMA_VERSION &&
    hasWhatsAppAudit &&
    hasMarketplace
  ) {
    return cached;
  }

  const client = createPrismaClient();
  // Always reuse one client (dev + prod). With the Proxy below, skipping the
  // cache in production recreated a pool on every prisma.* access — very slow on remote Postgres.
  globalForPrisma.prisma = client;
  globalForPrisma.prismaSchemaVersion = PRISMA_SCHEMA_VERSION;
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
