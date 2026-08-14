import { endOfMonth, format, startOfMonth } from 'date-fns';
import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';
import { findEffectiveAllocationPeriod } from '@/lib/allocation-rules';
import {
  ensureAllocationTracking,
  ensureIncomeAllocationPlan,
  ensureUnallocatedIncomePlan,
} from '@/lib/allocation-tracking';
import { whereOperatingTransaction } from '@/lib/transactions/filters';

type DbClient = PrismaClient | Prisma.TransactionClient;

export type TxLike = {
  id: string;
  date: Date;
  amount: number;
  type: string;
  categoryId: string;
  companyId: string;
  description?: string;
  accountId?: string | null;
  allocationCategoryId?: string | null;
};

export type PocketBalance = {
  id: string;
  name: string;
  color: string | null;
  kind: string;
  /** @deprecated Use percentage — kept for UI compat (= display weight within account) */
  sharePercent: number;
  accountId: string | null;
  accountName: string | null;
  accountColor: string | null;
  accountBalance: number | null;
  /** Derived from linked account using income % within that account group */
  displayBalance: number;
  /** Alias of displayBalance */
  balance: number;
  monthIn: number;
  monthOut: number;
  percentage: number;
  difference: number | null;
  allocationGroupId: string | null;
  group: { id: string; name: string; color: string | null; sortOrder: number } | null;
};

const EPS = 0.01;

/**
 * Within one rekening, split display by income % of sibling pockets.
 * 1 pocket → 100% of account. Multiple → weight by percentage (equal if all 0).
 */
export function displayWeightWithinAccount(
  pocketId: string,
  siblings: { id: string; percentage: number }[]
): number {
  if (siblings.length === 0) return 0;
  if (siblings.length === 1) return siblings[0].id === pocketId ? 1 : 0;

  const totalPct = siblings.reduce((s, p) => s + (p.percentage || 0), 0);
  const self = siblings.find((p) => p.id === pocketId);
  if (!self) return 0;

  if (totalPct <= EPS) {
    return 1 / siblings.length;
  }
  return (self.percentage || 0) / totalPct;
}

async function getBudgetRules(db: DbClient, companyId: string, period: string) {
  const effectivePeriod = await findEffectiveAllocationPeriod(db, companyId, period);
  if (!effectivePeriod) return [];

  const rules = await db.budgetAllocation.findMany({
    where: { companyId, period: effectivePeriod },
    include: {
      allocationCategory: {
        select: { id: true, name: true, sortOrder: true, kind: true },
      },
    },
    orderBy: { allocationCategory: { sortOrder: 'asc' } },
  });

  return rules
    .filter(
      (r) =>
        r.allocationCategory &&
        r.allocationCategory.kind !== ALLOCATION_KIND.UNALLOCATED
    )
    .map((r) => ({
      allocationCategoryId: r.allocationCategoryId,
      percentage: r.percentage || 0,
      sortOrder: r.allocationCategory.sortOrder,
    }));
}

export async function removeLedgerForTransaction(db: DbClient, transactionId: string) {
  await db.allocationLedger.deleteMany({ where: { transactionId } });
}

export async function distributeIncomeToPockets(db: DbClient, tx: TxLike) {
  if (tx.amount <= 0) return;

  const note = tx.description ? `Alokasi dari: ${tx.description}` : null;

  // Reuse the frozen rule snapshot instead of reading the latest percentages.
  const plan = await ensureIncomeAllocationPlan(db, tx);
  if (!plan || plan.targets.length === 0) return;

  const categoryIds = plan.targets
    .map((target) => target.allocationCategoryId)
    .filter((id): id is string => !!id);
  const currentCategories = await db.allocationCategory.findMany({
    where: { companyId: tx.companyId, id: { in: categoryIds } },
    select: { id: true },
  });
  const currentCategoryIds = new Set(currentCategories.map((category) => category.id));
  const entries = plan.targets.filter(
    (target) =>
      !!target.allocationCategoryId &&
      currentCategoryIds.has(target.allocationCategoryId) &&
      target.amount > EPS
  );
  if (entries.length === 0) return;

  await db.allocationLedger.createMany({
    data: entries.map((target) => ({
      date: tx.date,
      amount: target.amount,
      type: 'INCOME_ALLOC',
      allocationCategoryId: target.allocationCategoryId!,
      transactionId: tx.id,
      companyId: tx.companyId,
      note,
    })),
  });
}

async function getPocketsForAccount(db: DbClient, companyId: string, accountId: string) {
  return db.allocationCategory.findMany({
    where: {
      companyId,
      accountId,
      kind: { not: ALLOCATION_KIND.UNALLOCATED },
    },
    select: { id: true, name: true },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
}

/** Resolve / validate kantong for rekening. UI path requires explicit pick when multi-pocket. */
export async function resolveExpenseAllocationCategory(
  db: DbClient,
  params: {
    companyId: string;
    accountId: string;
    allocationCategoryId?: string | null;
    requireForMulti?: boolean;
  }
): Promise<{ ok: true; allocationCategoryId: string | null } | { ok: false; error: string }> {
  return resolvePocketForAccount(db, params);
}

/** Alias — dipakai pengeluaran, utang, dan piutang. */
export async function resolvePocketForAccount(
  db: DbClient,
  params: {
    companyId: string;
    accountId: string;
    allocationCategoryId?: string | null;
    requireForMulti?: boolean;
  }
): Promise<{ ok: true; allocationCategoryId: string | null } | { ok: false; error: string }> {
  const pockets = await getPocketsForAccount(db, params.companyId, params.accountId);

  if (pockets.length === 0) {
    return { ok: true, allocationCategoryId: null };
  }

  if (pockets.length === 1) {
    return { ok: true, allocationCategoryId: pockets[0].id };
  }

  const chosen = params.allocationCategoryId?.trim() || null;
  if (!chosen) {
    if (params.requireForMulti) {
      return {
        ok: false,
        error: 'Pilih kantong — rekening ini punya lebih dari satu kantong',
      };
    }
    return { ok: true, allocationCategoryId: null };
  }

  const match = pockets.find((p) => p.id === chosen);
  if (!match) {
    return { ok: false, error: 'Kantong tidak valid untuk rekening ini' };
  }

  return { ok: true, allocationCategoryId: chosen };
}

export async function applyExpenseToPocket(db: DbClient, tx: TxLike) {
  if (tx.amount <= 0 || !tx.accountId) return;

  const amount = Math.abs(tx.amount);
  const note = tx.description ? `Pengeluaran: ${tx.description}` : null;

  if (tx.allocationCategoryId) {
    await db.allocationLedger.create({
      data: {
        date: tx.date,
        amount: -amount,
        type: 'EXPENSE',
        allocationCategoryId: tx.allocationCategoryId,
        transactionId: tx.id,
        companyId: tx.companyId,
        note,
      },
    });
    return;
  }

  const pockets = await getPocketsForAccount(db, tx.companyId, tx.accountId);
  if (pockets.length === 0) return;

  if (pockets.length === 1) {
    await db.allocationLedger.create({
      data: {
        date: tx.date,
        amount: -amount,
        type: 'EXPENSE',
        allocationCategoryId: pockets[0].id,
        transactionId: tx.id,
        companyId: tx.companyId,
        note,
      },
    });
    return;
  }

  // Non-UI paths (utang, WhatsApp): split by income % when no explicit pocket
  const period = format(tx.date, 'yyyy-MM');
  const rules = await getBudgetRules(db, tx.companyId, period);
  const ruleById = new Map(rules.map((r) => [r.allocationCategoryId, r.percentage || 0]));
  const weighted = pockets.map((p) => ({
    id: p.id,
    percentage: ruleById.get(p.id) || 0,
  }));
  const totalPct = weighted.reduce((s, w) => s + w.percentage, 0);

  const entries =
    totalPct > EPS
      ? weighted
          .filter((w) => w.percentage > 0)
          .map((w) => ({
            allocationCategoryId: w.id,
            amount: amount * (w.percentage / totalPct),
          }))
      : weighted.map((w) => ({
          allocationCategoryId: w.id,
          amount: amount / weighted.length,
        }));

  await db.allocationLedger.createMany({
    data: entries
      .filter((e) => e.amount > EPS)
      .map(({ allocationCategoryId, amount: share }) => ({
        date: tx.date,
        amount: -share,
        type: 'EXPENSE',
        allocationCategoryId,
        transactionId: tx.id,
        companyId: tx.companyId,
        note,
      })),
  });
}

export type SyncLedgerOptions = {
  allocateIncome?: boolean;
};

export async function syncLedgerForTransaction(
  db: DbClient,
  tx: TxLike,
  options?: SyncLedgerOptions
) {
  await removeLedgerForTransaction(db, tx.id);
  if (tx.type === 'INCOME') {
    if (options?.allocateIncome === false) {
      await ensureUnallocatedIncomePlan(db, tx);
      return;
    }
    if (options?.allocateIncome === true) {
      await db.incomeAllocationPlan.deleteMany({
        where: { transactionId: tx.id, mode: 'NONE' },
      });
    }
    await distributeIncomeToPockets(db, tx);
  } else if (tx.type === 'EXPENSE') {
    await db.incomeAllocationPlan.deleteMany({ where: { transactionId: tx.id } });
    await applyExpenseToPocket(db, tx);
  } else {
    await db.incomeAllocationPlan.deleteMany({ where: { transactionId: tx.id } });
  }
}

export async function getPocketBalances(
  companyId: string,
  options?: {
    period?: string;
    accountBalances?: Map<string, number>;
    flowRange?: { start: Date; end: Date };
    includeUnallocated?: boolean;
    db?: DbClient;
  }
): Promise<PocketBalance[]> {
  const db = options?.db ?? prisma;
  const period = options?.period || format(new Date(), 'yyyy-MM');
  const effectivePeriod = await findEffectiveAllocationPeriod(db, companyId, period);
  const flowStart =
    options?.flowRange?.start ??
    startOfMonth(options?.period ? new Date(`${period}-01T12:00:00`) : new Date());
  const flowEnd =
    options?.flowRange?.end ??
    endOfMonth(options?.period ? new Date(`${period}-01T12:00:00`) : new Date());

  const categories = await db.allocationCategory.findMany({
    where: {
      companyId,
      ...(options?.includeUnallocated
        ? {}
        : { kind: { not: ALLOCATION_KIND.UNALLOCATED } }),
    },
    include: {
      account: { select: { id: true, name: true, color: true } },
      allocationGroup: { select: { id: true, name: true, color: true, sortOrder: true } },
      budgets: { where: { period: effectivePeriod ?? period } },
    },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

  const monthRows = await db.allocationLedger.findMany({
    where: {
      companyId,
      date: { gte: flowStart, lte: flowEnd },
      type: { in: ['INCOME_ALLOC', 'EXPENSE'] },
    },
    select: { allocationCategoryId: true, amount: true, type: true },
  });

  const trackedRows = await db.allocationLedger.findMany({
    where: {
      companyId,
      type: {
        in: [
          'INCOME_ALLOC',
          'EXPENSE',
          'ADVANCE_OUT',
          'ADVANCE_IN',
          'ADVANCE_REPAYMENT_OUT',
          'ADVANCE_REPAYMENT_IN',
          'ADVANCE_REVERSAL_OUT',
          'ADVANCE_REVERSAL_IN',
          'ADVANCE_REPAYMENT_REVERSAL_OUT',
          'ADVANCE_REPAYMENT_REVERSAL_IN',
        ],
      },
    },
    select: { allocationCategoryId: true, amount: true },
  });

  const sourceTransfers = await db.accountTransfer.findMany({
    where: {
      companyId,
      fromAllocationCategoryId: { not: null },
    },
    select: { fromAllocationCategoryId: true, amount: true },
  });

  const trackedMap = new Map<string, number>();
  for (const row of trackedRows) {
    trackedMap.set(
      row.allocationCategoryId,
      (trackedMap.get(row.allocationCategoryId) || 0) + row.amount
    );
  }

  for (const transfer of sourceTransfers) {
    const pocketId = transfer.fromAllocationCategoryId;
    if (!pocketId) continue;
    trackedMap.set(
      pocketId,
      (trackedMap.get(pocketId) || 0) - transfer.amount
    );
  }

  const monthInMap = new Map<string, number>();
  const monthOutMap = new Map<string, number>();
  for (const row of monthRows) {
    if (row.type === 'INCOME_ALLOC' && row.amount >= 0) {
      monthInMap.set(
        row.allocationCategoryId,
        (monthInMap.get(row.allocationCategoryId) || 0) + row.amount
      );
    } else if (row.type === 'EXPENSE' || row.amount < 0) {
      monthOutMap.set(
        row.allocationCategoryId,
        (monthOutMap.get(row.allocationCategoryId) || 0) + Math.abs(row.amount)
      );
    }
  }

  // Sibling groups by account for display split via income %
  const byAccount = new Map<string, { id: string; percentage: number }[]>();
  for (const cat of categories) {
    const accountId = cat.accountId || cat.account?.id;
    if (!accountId) continue;
    const pct = cat.budgets[0]?.percentage ?? 0;
    const list = byAccount.get(accountId) || [];
    list.push({ id: cat.id, percentage: pct });
    byAccount.set(accountId, list);
  }

  return categories.map((cat) => {
    const budget = cat.budgets[0];
    const percentage = budget?.percentage ?? 0;
    const accountId = cat.accountId || cat.account?.id || null;
    const accountBalance =
      accountId != null ? (options?.accountBalances?.get(accountId) ?? null) : null;

    const siblings = accountId ? byAccount.get(accountId) || [] : [];
    const weight = displayWeightWithinAccount(cat.id, siblings);

    let displayBalance = 0;
    if (accountBalance != null) {
      if (siblings.length <= 1) {
        displayBalance = accountBalance;
      } else {
        const sumTracked = siblings.reduce((s, p) => s + (trackedMap.get(p.id) || 0), 0);
        const untracked = accountBalance - sumTracked;
        const tracked = trackedMap.get(cat.id) || 0;
        displayBalance = tracked + untracked * weight;
      }
    }

    const displaySharePct = weight * 100;

    return {
      id: cat.id,
      name: cat.name,
      color: cat.color,
      kind: cat.kind || ALLOCATION_KIND.USER,
      sharePercent: displaySharePct,
      accountId,
      accountName: cat.account?.name ?? null,
      accountColor: cat.account?.color ?? null,
      accountBalance,
      displayBalance,
      balance: displayBalance,
      monthIn: monthInMap.get(cat.id) || 0,
      monthOut: monthOutMap.get(cat.id) || 0,
      percentage,
      difference: accountBalance != null ? accountBalance - displayBalance : null,
      allocationGroupId: cat.allocationGroupId,
      group: cat.allocationGroup
        ? {
            id: cat.allocationGroup.id,
            name: cat.allocationGroup.name,
            color: cat.allocationGroup.color,
            sortOrder: cat.allocationGroup.sortOrder,
          }
        : null,
    };
  });
}

/**
 * Replay income/expense ledgers from transactions (force rebuild).
 * Does not create UNALLOCATED pockets.
 */
export async function backfillLedgers(companyId: string, force = false) {
  await ensureAllocationTracking(companyId);

  const [ledgerCount, txCount] = await Promise.all([
    prisma.allocationLedger.count({
      where: { companyId, type: { in: ['INCOME_ALLOC', 'EXPENSE'] } },
    }),
    prisma.transaction.count({ where: { companyId } }),
  ]);

  if (!force && (ledgerCount > 0 || txCount === 0)) {
    return { skipped: true, ledgerCount, txCount };
  }

  const transactions = await prisma.transaction.findMany({
    where: whereOperatingTransaction({ companyId }),
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      date: true,
      amount: true,
      type: true,
      categoryId: true,
      companyId: true,
      description: true,
      accountId: true,
      allocationCategoryId: true,
    },
  });

  await prisma.$transaction(async (tx) => {
    await tx.allocationLedger.deleteMany({
      where: { companyId, type: { in: ['INCOME_ALLOC', 'EXPENSE'] } },
    });
    for (const row of transactions) {
      await syncLedgerForTransaction(tx, row);
    }
  });

  return { skipped: false, ledgerCount: 0, txCount: transactions.length, rebuilt: transactions.length };
}

export async function ensureLedgersBackfilled(companyId: string) {
  await ensureAllocationTracking(companyId);

  const [ledgerCount, txCount] = await Promise.all([
    prisma.allocationLedger.count({
      where: { companyId, type: { in: ['INCOME_ALLOC', 'EXPENSE'] } },
    }),
    prisma.transaction.count({ where: { companyId } }),
  ]);

  if (txCount > 0 && ledgerCount === 0) {
    await backfillLedgers(companyId, true);
  } else {
    // A new month inherits the latest allocation percentages. Repair income
    // snapshots that were created before those inherited rules were resolved.
    await repairMissingIncomeAllocationPlans(companyId);
    // Repair expenses that never wrote a pocket ledger (no kategori link / old logic)
    await repairMissingExpenseLedgers(companyId);
  }

  // Utang/piutang tidak boleh punya ledger kantong
  await stripDebtAllocationLedgers(companyId);

  return { skipped: true, ledgerCount, txCount };
}

/** Sync tracked split-income plans that were created without allocation targets. */
export async function repairMissingIncomeAllocationPlans(companyId: string) {
  const plans = await prisma.incomeAllocationPlan.findMany({
    where: {
      companyId,
      tracked: true,
      mode: 'SPLIT',
      targets: { none: {} },
    },
    select: {
      transaction: {
        select: {
          id: true,
          date: true,
          amount: true,
          type: true,
          categoryId: true,
          companyId: true,
          description: true,
          accountId: true,
          allocationCategoryId: true,
        },
      },
    },
  });
  if (plans.length === 0) return { repaired: 0 };

  let repaired = 0;
  await prisma.$transaction(async (db) => {
    for (const { transaction } of plans) {
      await syncLedgerForTransaction(db, transaction);
      const targetCount = await db.incomeAllocationTarget.count({
        where: { plan: { transactionId: transaction.id } },
      });
      if (targetCount > 0) repaired += 1;
    }
  });

  return { repaired };
}

/** Hapus ledger kantong yang tersambung ke transaksi utang/piutang. */
export async function stripDebtAllocationLedgers(companyId: string) {
  const [openings, payments] = await Promise.all([
    prisma.debt.findMany({
      where: { companyId, openingTransactionId: { not: null } },
      select: { openingTransactionId: true },
    }),
    prisma.debtPayment.findMany({
      where: { companyId, transactionId: { not: null } },
      select: { transactionId: true },
    }),
  ]);

  const ids = [
    ...openings.map((d) => d.openingTransactionId).filter((id): id is string => !!id),
    ...payments.map((p) => p.transactionId).filter((id): id is string => !!id),
  ];
  if (ids.length === 0) return { removed: 0 };

  const result = await prisma.allocationLedger.deleteMany({
    where: { companyId, transactionId: { in: ids } },
  });
  await prisma.incomeAllocationPlan.deleteMany({
    where: { companyId, transactionId: { in: ids } },
  });
  return { removed: result.count };
}

/** Sync EXPENSE transactions that have no allocationLedger row yet. */
export async function repairMissingExpenseLedgers(companyId: string) {
  const expenses = await prisma.transaction.findMany({
    where: whereOperatingTransaction({ companyId, type: 'EXPENSE' }),
    select: {
      id: true,
      date: true,
      amount: true,
      type: true,
      categoryId: true,
      companyId: true,
      description: true,
      accountId: true,
      allocationCategoryId: true,
    },
  });
  if (expenses.length === 0) return { repaired: 0 };

  const existing = await prisma.allocationLedger.findMany({
    where: {
      companyId,
      type: 'EXPENSE',
      transactionId: { in: expenses.map((e) => e.id) },
    },
    select: { transactionId: true },
  });
  const hasLedger = new Set(existing.map((e) => e.transactionId).filter(Boolean) as string[]);

  let repaired = 0;
  for (const row of expenses) {
    if (hasLedger.has(row.id)) continue;
    await syncLedgerForTransaction(prisma, row);
    repaired += 1;
  }
  return { repaired };
}

/** Setup progress for onboarding gate. */
export async function getCompanySetupStatus(companyId: string) {
  const [accountCount, pocketCount, company] = await Promise.all([
    prisma.account.count({ where: { companyId } }),
    prisma.allocationCategory.count({
      where: { companyId, kind: ALLOCATION_KIND.USER },
    }),
    prisma.company.findUnique({
      where: { id: companyId },
      select: { tutorialStep: true },
    }),
  ]);

  const isComplete = accountCount > 0 && pocketCount > 0;

  return {
    accountCount,
    pocketCount,
    needsAccount: accountCount === 0,
    needsPocket: accountCount > 0 && pocketCount === 0,
    isComplete,
    tutorialStep: company?.tutorialStep || 'SETUP',
  };
}

export async function setCompanyTutorialStep(companyId: string, step: string) {
  return prisma.company.update({
    where: { id: companyId },
    data: { tutorialStep: step },
    select: { tutorialStep: true },
  });
}
