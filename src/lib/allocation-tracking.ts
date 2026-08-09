import 'server-only';

import { endOfMonth, format, startOfMonth } from 'date-fns';
import type { Prisma, PrismaClient } from '@prisma/client';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';
import { findEffectiveAllocationPeriod } from '@/lib/allocation-rules';
import { prisma } from '@/lib/prisma';
import { whereOperatingTransaction } from '@/lib/transactions/filters';

type DbClient = PrismaClient | Prisma.TransactionClient;

export type AllocationIncomeTx = {
  id: string;
  date: Date;
  amount: number;
  type: string;
  companyId: string;
  accountId?: string | null;
  allocationCategoryId?: string | null;
};

type ExistingLedgerTarget = {
  allocationCategoryId: string;
  amount: number;
};

export const ALLOCATION_TRANSFER_PURPOSE = {
  GENERAL: 'GENERAL',
  RECOMMENDATION: 'ALLOCATION_RECOMMENDATION',
  LEGACY: 'LEGACY_ALLOCATION',
} as const;

export type TrackedAllocationPosition = {
  accountId: string;
  accountName: string;
  accountColor: string | null;
  targetAmount: number;
  incomeReceived: number;
  allocationTransferIn: number;
  allocationTransferOut: number;
  targetBreakdown: {
    pocketName: string;
    amount: number;
  }[];
};

const EPS = 0.01;

async function sourceAccountSnapshot(
  db: DbClient,
  companyId: string,
  accountId?: string | null
) {
  if (!accountId) return null;
  return db.account.findFirst({
    where: { id: accountId, companyId },
    select: { id: true, name: true },
  });
}

async function targetSnapshotsFromLedger(
  db: DbClient,
  tx: AllocationIncomeTx,
  ledgerRows: ExistingLedgerTarget[]
) {
  if (ledgerRows.length === 0 || tx.amount <= EPS) return [];

  const categoryIds = [...new Set(ledgerRows.map((row) => row.allocationCategoryId))];
  const categories = await db.allocationCategory.findMany({
    where: { companyId: tx.companyId, id: { in: categoryIds } },
    include: {
      account: { select: { id: true, name: true, color: true } },
    },
  });
  const byId = new Map(categories.map((category) => [category.id, category]));

  return ledgerRows
    .map((row, index) => {
      const category = byId.get(row.allocationCategoryId);
      if (!category || row.amount <= EPS) return null;
      return {
        allocationCategoryId: category.id,
        pocketName: category.name,
        pocketColor: category.color,
        targetAccountId: category.account?.id ?? null,
        targetAccountName: category.account?.name ?? null,
        targetAccountColor: category.account?.color ?? null,
        percentage: (row.amount / tx.amount) * 100,
        amount: row.amount,
        sortOrder: category.sortOrder ?? index,
      };
    })
    .filter((row): row is NonNullable<typeof row> => !!row);
}

async function targetSnapshotsFromRules(db: DbClient, tx: AllocationIncomeTx) {
  if (tx.allocationCategoryId) {
    const category = await db.allocationCategory.findFirst({
      where: { id: tx.allocationCategoryId, companyId: tx.companyId },
      include: {
        account: { select: { id: true, name: true, color: true } },
      },
    });
    if (!category) return [];
    return [
      {
        allocationCategoryId: category.id,
        pocketName: category.name,
        pocketColor: category.color,
        targetAccountId: category.account?.id ?? null,
        targetAccountName: category.account?.name ?? null,
        targetAccountColor: category.account?.color ?? null,
        percentage: 100,
        amount: tx.amount,
        sortOrder: category.sortOrder,
      },
    ];
  }

  const requestedPeriod = format(tx.date, 'yyyy-MM');
  const period = await findEffectiveAllocationPeriod(
    db,
    tx.companyId,
    requestedPeriod
  );
  if (!period) return [];

  const rules = await db.budgetAllocation.findMany({
    where: { companyId: tx.companyId, period, percentage: { gt: 0 } },
    include: {
      allocationCategory: {
        include: {
          account: { select: { id: true, name: true, color: true } },
        },
      },
    },
    orderBy: { allocationCategory: { sortOrder: 'asc' } },
  });

  return rules
    .filter(
      (rule) =>
        rule.allocationCategory &&
        rule.allocationCategory.kind !== ALLOCATION_KIND.UNALLOCATED &&
        rule.percentage > EPS
    )
    .map((rule) => ({
      allocationCategoryId: rule.allocationCategoryId,
      pocketName: rule.allocationCategory.name,
      pocketColor: rule.allocationCategory.color,
      targetAccountId: rule.allocationCategory.account?.id ?? null,
      targetAccountName: rule.allocationCategory.account?.name ?? null,
      targetAccountColor: rule.allocationCategory.account?.color ?? null,
      percentage: rule.percentage,
      amount: tx.amount * (rule.percentage / 100),
      sortOrder: rule.allocationCategory.sortOrder,
    }));
}

/**
 * Create the immutable rule snapshot once. Later transaction edits update the
 * amounts using the stored percentages, never the latest budget rules.
 */
export async function ensureIncomeAllocationPlan(
  db: DbClient,
  tx: AllocationIncomeTx,
  options?: {
    tracked?: boolean;
    existingLedgerRows?: ExistingLedgerTarget[];
  }
) {
  if (tx.type !== 'INCOME' || tx.amount <= 0) return null;

  const existing = await db.incomeAllocationPlan.findUnique({
    where: { transactionId: tx.id },
    include: { targets: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } },
  });
  const source = await sourceAccountSnapshot(db, tx.companyId, tx.accountId);

  if (existing) {
    const missingSnapshots =
      existing.mode === 'SPLIT' && existing.targets.length === 0
        ? await targetSnapshotsFromRules(db, tx)
        : [];

    await db.incomeAllocationPlan.update({
      where: { id: existing.id },
      data: {
        date: tx.date,
        incomeAmount: tx.amount,
        sourceAccountId: tx.accountId ?? null,
        sourceAccountName: source?.name ?? existing.sourceAccountName,
        ...(missingSnapshots.length
          ? { targets: { create: missingSnapshots } }
          : {}),
      },
    });
    await Promise.all(
      existing.targets.map((target) =>
        db.incomeAllocationTarget.update({
          where: { id: target.id },
          data: { amount: tx.amount * (target.percentage / 100) },
        })
      )
    );
    return db.incomeAllocationPlan.findUnique({
      where: { id: existing.id },
      include: { targets: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } },
    });
  }

  const snapshots = options?.existingLedgerRows?.length
    ? await targetSnapshotsFromLedger(db, tx, options.existingLedgerRows)
    : await targetSnapshotsFromRules(db, tx);

  return db.incomeAllocationPlan.create({
    data: {
      transactionId: tx.id,
      companyId: tx.companyId,
      sourceAccountId: tx.accountId ?? null,
      sourceAccountName: source?.name ?? null,
      date: tx.date,
      incomeAmount: tx.amount,
      mode: tx.allocationCategoryId ? 'DIRECT' : 'SPLIT',
      tracked: options?.tracked ?? true,
      targets: snapshots.length ? { create: snapshots } : undefined,
    },
    include: { targets: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } },
  });
}

export async function ensureUnallocatedIncomePlan(
  db: DbClient,
  tx: AllocationIncomeTx
) {
  if (tx.type !== 'INCOME' || tx.amount <= 0) return null;

  const source = await sourceAccountSnapshot(db, tx.companyId, tx.accountId);
  return db.incomeAllocationPlan.upsert({
    where: { transactionId: tx.id },
    create: {
      transactionId: tx.id,
      companyId: tx.companyId,
      sourceAccountId: tx.accountId ?? null,
      sourceAccountName: source?.name ?? null,
      date: tx.date,
      incomeAmount: tx.amount,
      mode: 'NONE',
      tracked: true,
    },
    update: {
      sourceAccountId: tx.accountId ?? null,
      sourceAccountName: source?.name ?? null,
      date: tx.date,
      incomeAmount: tx.amount,
      mode: 'NONE',
      tracked: true,
      targets: { deleteMany: {} },
    },
    include: { targets: true },
  });
}

/**
 * One-time compatibility cutover:
 * - preserve existing ledger amounts as rule snapshots;
 * - only the current month starts as an open carry-over position;
 * - classify transfers that the old formula already counted as legacy allocation transfers.
 */
export async function ensureAllocationTracking(companyId: string) {
  const existingState = await prisma.allocationTrackingState.findUnique({
    where: { companyId },
  });
  if (existingState) return existingState;

  const initializedAt = new Date();
  const legacyPeriodStart = startOfMonth(initializedAt);
  const legacyPeriodEnd = endOfMonth(initializedAt);

  try {
    return await prisma.$transaction(async (db) => {
      const state = await db.allocationTrackingState.findUnique({ where: { companyId } });
      if (state) return state;

      const transactions = await db.transaction.findMany({
        where: whereOperatingTransaction({ companyId, type: 'INCOME' }),
        select: {
          id: true,
          date: true,
          amount: true,
          type: true,
          companyId: true,
          accountId: true,
          allocationCategoryId: true,
          ledgers: {
            where: { type: 'INCOME_ALLOC' },
            select: { allocationCategoryId: true, amount: true },
          },
        },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      });

      for (const tx of transactions) {
        await ensureIncomeAllocationPlan(db, tx, {
          tracked: tx.date >= legacyPeriodStart && tx.date <= legacyPeriodEnd,
          existingLedgerRows: tx.ledgers,
        });
      }

      const trackedPlans = await db.incomeAllocationPlan.findMany({
        where: { companyId, tracked: true, mode: 'SPLIT' },
        select: {
          targets: {
            where: { targetAccountId: { not: null } },
            select: { targetAccountId: true },
          },
        },
      });
      const linkedAccountIds = [
        ...new Set(
          trackedPlans.flatMap((plan) =>
            plan.targets
              .map((target) => target.targetAccountId)
              .filter((id): id is string => !!id)
          )
        ),
      ];

      if (linkedAccountIds.length > 1) {
        await db.accountTransfer.updateMany({
          where: {
            companyId,
            purpose: null,
            date: { gte: legacyPeriodStart, lte: legacyPeriodEnd },
            fromAccountId: { in: linkedAccountIds },
            toAccountId: { in: linkedAccountIds },
          },
          data: { purpose: ALLOCATION_TRANSFER_PURPOSE.LEGACY },
        });
      }
      await db.accountTransfer.updateMany({
        where: { companyId, purpose: null },
        data: { purpose: ALLOCATION_TRANSFER_PURPOSE.GENERAL },
      });

      return db.allocationTrackingState.create({
        data: { companyId, initializedAt, legacyPeriodStart },
      });
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
    ) {
      const state = await prisma.allocationTrackingState.findUnique({ where: { companyId } });
      if (state) return state;
    }
    throw error;
  }
}

export async function loadTrackedAllocationPositions(
  companyId: string,
  accounts: { id: string; name: string; color: string | null; balance: number }[]
): Promise<TrackedAllocationPosition[]> {
  await ensureAllocationTracking(companyId);

  const [plans, transfers] = await Promise.all([
    prisma.incomeAllocationPlan.findMany({
      where: { companyId, tracked: true, mode: 'SPLIT' },
      include: { targets: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    }),
    prisma.accountTransfer.findMany({
      where: {
        companyId,
        purpose: {
          in: [
            ALLOCATION_TRANSFER_PURPOSE.RECOMMENDATION,
            ALLOCATION_TRANSFER_PURPOSE.LEGACY,
          ],
        },
      },
      select: { fromAccountId: true, toAccountId: true, amount: true },
    }),
  ]);

  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const targetAccountIds = new Set(
    plans.flatMap((plan) =>
      plan.targets
        .map((target) => target.targetAccountId)
        .filter((id): id is string => !!id && accountById.has(id))
    )
  );
  const includedPlans = plans.filter(
    (plan) => !!plan.sourceAccountId && targetAccountIds.has(plan.sourceAccountId)
  );

  const rows = new Map<
    string,
    TrackedAllocationPosition & { breakdownMap: Map<string, number> }
  >();
  for (const accountId of targetAccountIds) {
    const account = accountById.get(accountId);
    if (!account) continue;
    rows.set(accountId, {
      accountId,
      accountName: account.name,
      accountColor: account.color,
      targetAmount: 0,
      incomeReceived: 0,
      allocationTransferIn: 0,
      allocationTransferOut: 0,
      targetBreakdown: [],
      breakdownMap: new Map(),
    });
  }

  for (const plan of includedPlans) {
    if (plan.sourceAccountId) {
      const sourceRow = rows.get(plan.sourceAccountId);
      if (sourceRow) sourceRow.incomeReceived += plan.incomeAmount;
    }
    for (const target of plan.targets) {
      if (!target.targetAccountId) continue;
      const targetRow = rows.get(target.targetAccountId);
      if (!targetRow) continue;
      targetRow.targetAmount += target.amount;
      targetRow.breakdownMap.set(
        target.pocketName,
        (targetRow.breakdownMap.get(target.pocketName) || 0) + target.amount
      );
    }
  }

  for (const transfer of transfers) {
    const from = rows.get(transfer.fromAccountId);
    const to = rows.get(transfer.toAccountId);
    if (!from || !to) continue;
    from.allocationTransferOut += transfer.amount;
    to.allocationTransferIn += transfer.amount;
  }

  return Array.from(rows.values()).map(({ breakdownMap, ...row }) => ({
    ...row,
    targetBreakdown: Array.from(breakdownMap, ([pocketName, amount]) => ({
      pocketName,
      amount,
    })).sort((a, b) => b.amount - a.amount),
  }));
}
