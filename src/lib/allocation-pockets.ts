import { endOfMonth, format, startOfMonth } from 'date-fns';
import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/prisma';

type DbClient = PrismaClient | Prisma.TransactionClient;

export type TxLike = {
  id: string;
  date: Date;
  amount: number;
  type: string;
  categoryId: string;
  companyId: string;
  description?: string;
};

export type PocketBalance = {
  id: string;
  name: string;
  color: string | null;
  accountId: string | null;
  accountName: string | null;
  accountColor: string | null;
  accountBalance: number | null;
  balance: number;
  monthIn: number;
  monthOut: number;
  percentage: number;
  difference: number | null; // accountBalance - pocket balance when linked
  expenseCategories: { id: string; name: string; color: string | null }[];
};

const EPS = 0.01;

async function getBudgetRules(db: DbClient, companyId: string, period: string) {
  const rules = await db.budgetAllocation.findMany({
    where: { companyId, period },
    include: {
      allocationCategory: {
        select: { id: true, name: true, sortOrder: true },
      },
    },
    orderBy: { allocationCategory: { sortOrder: 'asc' } },
  });

  return rules
    .filter((r) => r.allocationCategory)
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
  const period = format(tx.date, 'yyyy-MM');
  const rules = await getBudgetRules(db, tx.companyId, period);

  if (rules.length === 0 || tx.amount <= 0) return;

  const percentRules = rules.filter((r) => r.percentage > 0);
  if (percentRules.length === 0) return;

  const entries: { allocationCategoryId: string; amount: number }[] = [];
  for (const rule of percentRules) {
    const share = tx.amount * (rule.percentage / 100);
    if (share > EPS) {
      entries.push({ allocationCategoryId: rule.allocationCategoryId, amount: share });
    }
  }

  if (entries.length === 0) return;

  await db.allocationLedger.createMany({
    data: entries.map(({ allocationCategoryId, amount }) => ({
      date: tx.date,
      amount,
      type: 'INCOME_ALLOC',
      allocationCategoryId,
      transactionId: tx.id,
      companyId: tx.companyId,
      note: tx.description ? `Alokasi dari: ${tx.description}` : null,
    })),
  });
}

export async function applyExpenseToPocket(db: DbClient, tx: TxLike) {
  if (tx.amount <= 0) return;

  const link = await db.allocationExpenseCategory.findUnique({
    where: { categoryId: tx.categoryId },
    select: { allocationCategoryId: true },
  });

  if (!link) return;

  await db.allocationLedger.create({
    data: {
      date: tx.date,
      amount: -Math.abs(tx.amount),
      type: 'EXPENSE',
      allocationCategoryId: link.allocationCategoryId,
      transactionId: tx.id,
      companyId: tx.companyId,
      note: tx.description ? `Pengeluaran: ${tx.description}` : null,
    },
  });
}

export async function syncLedgerForTransaction(db: DbClient, tx: TxLike) {
  await removeLedgerForTransaction(db, tx.id);
  if (tx.type === 'INCOME') {
    await distributeIncomeToPockets(db, tx);
  } else if (tx.type === 'EXPENSE') {
    await applyExpenseToPocket(db, tx);
  }
}

export async function getPocketBalances(
  companyId: string,
  options?: {
    period?: string;
    accountBalances?: Map<string, number>;
    flowRange?: { start: Date; end: Date };
  }
): Promise<PocketBalance[]> {
  const period = options?.period || format(new Date(), 'yyyy-MM');
  const flowStart = options?.flowRange?.start ?? startOfMonth(options?.period ? new Date(`${period}-01T12:00:00`) : new Date());
  const flowEnd = options?.flowRange?.end ?? endOfMonth(options?.period ? new Date(`${period}-01T12:00:00`) : new Date());

  const categories = await prisma.allocationCategory.findMany({
    where: { companyId },
    include: {
      account: { select: { id: true, name: true, color: true } },
      expenseLinks: {
        include: { category: { select: { id: true, name: true, color: true } } },
      },
      budgets: { where: { period } },
    },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

  const ledgerSums = await prisma.allocationLedger.groupBy({
    by: ['allocationCategoryId'],
    where: { companyId },
    _sum: { amount: true },
  });
  const balanceMap = new Map(
    ledgerSums.map((r) => [r.allocationCategoryId, r._sum.amount || 0])
  );

  const monthRows = await prisma.allocationLedger.findMany({
    where: {
      companyId,
      date: { gte: flowStart, lte: flowEnd },
    },
    select: { allocationCategoryId: true, amount: true },
  });

  const monthInMap = new Map<string, number>();
  const monthOutMap = new Map<string, number>();
  for (const row of monthRows) {
    if (row.amount >= 0) {
      monthInMap.set(
        row.allocationCategoryId,
        (monthInMap.get(row.allocationCategoryId) || 0) + row.amount
      );
    } else {
      monthOutMap.set(
        row.allocationCategoryId,
        (monthOutMap.get(row.allocationCategoryId) || 0) + Math.abs(row.amount)
      );
    }
  }

  return categories.map((cat) => {
    const budget = cat.budgets[0];
    const balance = balanceMap.get(cat.id) || 0;
    const accountId = cat.accountId || cat.account?.id || null;
    const accountBalance =
      accountId != null
        ? (options?.accountBalances?.get(accountId) ?? null)
        : null;
    const difference = accountBalance != null ? accountBalance - balance : null;

    return {
      id: cat.id,
      name: cat.name,
      color: cat.color,
      accountId,
      accountName: cat.account?.name ?? null,
      accountColor: cat.account?.color ?? null,
      accountBalance,
      balance,
      monthIn: monthInMap.get(cat.id) || 0,
      monthOut: monthOutMap.get(cat.id) || 0,
      percentage: budget?.percentage ?? 0,
      difference,
      expenseCategories: cat.expenseLinks.map((l) => l.category),
    };
  });
}

/**
 * Replay all transactions into ledgers when company has txs but empty ledger
 * (or force=true to rebuild).
 */
export async function backfillLedgers(companyId: string, force = false) {
  const [ledgerCount, txCount] = await Promise.all([
    prisma.allocationLedger.count({ where: { companyId } }),
    prisma.transaction.count({ where: { companyId } }),
  ]);

  if (!force && (ledgerCount > 0 || txCount === 0)) {
    return { skipped: true, ledgerCount, txCount };
  }

  const transactions = await prisma.transaction.findMany({
    where: { companyId },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      date: true,
      amount: true,
      type: true,
      categoryId: true,
      companyId: true,
      description: true,
    },
  });

  await prisma.$transaction(async (tx) => {
    await tx.allocationLedger.deleteMany({ where: { companyId } });
    for (const row of transactions) {
      await syncLedgerForTransaction(tx, row);
    }
  });

  return { skipped: false, ledgerCount: 0, txCount: transactions.length, rebuilt: transactions.length };
}

/** Ensure ledgers exist for existing data (lazy backfill). */
export async function ensureLedgersBackfilled(companyId: string) {
  const [ledgerCount, txCount] = await Promise.all([
    prisma.allocationLedger.count({ where: { companyId } }),
    prisma.transaction.count({ where: { companyId } }),
  ]);

  if (txCount > 0 && ledgerCount === 0) {
    return backfillLedgers(companyId, true);
  }
  return { skipped: true, ledgerCount, txCount };
}
