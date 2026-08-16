import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

/** Bump when adding models so HMR drops a stale PrismaClient. */
const PRISMA_SCHEMA_VERSION = 23;

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaSchemaVersion?: number;
};

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }
  const configuredPoolMax = Number(process.env.DATABASE_POOL_MAX || 3);
  const adapter = new PrismaPg({
    connectionString,
    max:
      Number.isInteger(configuredPoolMax) && configuredPoolMax > 0
        ? Math.min(configuredPoolMax, 10)
        : 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  return new PrismaClient({
    adapter,
    transactionOptions: {
      // Remote Supabase connections can briefly queue behind other marketplace
      // writes. Prisma's 2s default maxWait is too short for that workload.
      maxWait: 15_000,
      timeout: 30_000,
    },
  });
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
  const hasAdminRoadmap =
    typeof (
      cached as
        | { adminAuditLog?: { findMany?: unknown }; planPriceVersion?: { findMany?: unknown } }
        | undefined
    )?.adminAuditLog?.findMany === 'function' &&
    typeof (
      cached as
        | { planPriceVersion?: { findMany?: unknown } }
        | undefined
    )?.planPriceVersion?.findMany === 'function' &&
    typeof (
      cached as
        | { planPresentation?: { findMany?: unknown } }
        | undefined
    )?.planPresentation?.findMany === 'function' &&
    typeof (
      cached as
        | { planEntitlementConfig?: { findMany?: unknown } }
        | undefined
    )?.planEntitlementConfig?.findMany === 'function';
  const hasWorkspaceActivity =
    typeof (
      cached as
        | { workspaceActivityLog?: { findMany?: unknown } }
        | undefined
    )?.workspaceActivityLog?.findMany === 'function';

  const hasAllocationTracking =
    typeof (
      cached as
        | {
            incomeAllocationPlan?: { findMany?: unknown };
            allocationTrackingState?: { findUnique?: unknown };
          }
        | undefined
    )?.incomeAllocationPlan?.findMany === 'function' &&
    typeof (
      cached as
        | { allocationTrackingState?: { findUnique?: unknown } }
        | undefined
    )?.allocationTrackingState?.findUnique === 'function';

  const hasMonthlyTarget =
    typeof (
      cached as
        | { monthlyTarget?: { findUnique?: unknown } }
        | undefined
    )?.monthlyTarget?.findUnique === 'function';

  if (
    cached &&
    globalForPrisma.prismaSchemaVersion === PRISMA_SCHEMA_VERSION &&
    hasWhatsAppAudit &&
    hasMarketplace &&
    hasAdminRoadmap &&
    hasWorkspaceActivity &&
    hasAllocationTracking &&
    hasMonthlyTarget
  ) {
    return cached;
  }

  if (cached) {
    // HMR can retain an older client after the schema changes. Release its pool
    // before replacing it so Supabase session-mode connections do not accumulate.
    void cached.$disconnect().catch(() => undefined);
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
