import 'server-only';

import type { Prisma, PrismaClient } from '@prisma/client';

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Allocation percentages keep applying until a newer period is explicitly saved.
 * YYYY-MM values sort chronologically, so the latest row at or before the
 * requested period is the effective rule set.
 */
export async function findEffectiveAllocationPeriod(
  db: DbClient,
  companyId: string,
  requestedPeriod: string
) {
  const latest = await db.budgetAllocation.findFirst({
    where: {
      companyId,
      period: { lte: requestedPeriod },
    },
    orderBy: { period: 'desc' },
    select: { period: true },
  });

  return latest?.period ?? null;
}
