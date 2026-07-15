import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ensureDebtOpeningCategories } from '@/lib/bootstrap-company';
import {
  removeLedgerForTransaction,
  resolvePocketForAccount,
  syncLedgerForTransaction,
} from '@/lib/allocation-pockets';

export type DebtType = 'UTANG' | 'PIUTANG';
export type DebtStatus = 'OPEN' | 'PARTIAL' | 'PAID' | 'CANCELED';

type DbClient = PrismaClient | Prisma.TransactionClient;

export function computeDebtStatus(amount: number, paid: number, current?: string): DebtStatus {
  if (current === 'CANCELED') return 'CANCELED';
  if (paid <= 0) return 'OPEN';
  if (paid + 0.0001 >= amount) return 'PAID';
  return 'PARTIAL';
}

export async function getDebtPaidTotal(debtId: string, excludePaymentId?: string) {
  const where: { debtId: string; id?: { not: string } } = { debtId };
  if (excludePaymentId) where.id = { not: excludePaymentId };
  const agg = await prisma.debtPayment.aggregate({
    where,
    _sum: { amount: true },
  });
  return agg._sum.amount || 0;
}

export async function getCompanyDebtSummaries(companyId: string) {
  const debts = await prisma.debt.findMany({
    where: {
      companyId,
      status: { in: ['OPEN', 'PARTIAL'] },
    },
    include: {
      payments: { select: { amount: true } },
    },
  });

  let outstandingUtang = 0;
  let outstandingPiutang = 0;
  let dueSoonCount = 0;
  const soon = new Date();
  soon.setDate(soon.getDate() + 7);

  for (const debt of debts) {
    const paid = debt.payments.reduce((sum, p) => sum + p.amount, 0);
    const remaining = Math.max(0, debt.amount - paid);
    if (debt.type === 'UTANG') outstandingUtang += remaining;
    else outstandingPiutang += remaining;
    if (debt.dueDate && debt.dueDate <= soon && remaining > 0) dueSoonCount += 1;
  }

  return { outstandingUtang, outstandingPiutang, dueSoonCount, openCount: debts.length };
}

export function openingTxType(debtType: DebtType): 'INCOME' | 'EXPENSE' {
  return debtType === 'UTANG' ? 'INCOME' : 'EXPENSE';
}

export function openingTxDescription(
  debtType: DebtType,
  title: string,
  contactName: string
): string {
  return debtType === 'UTANG'
    ? `Terima utang: ${title} · ${contactName}`
    : `Berikan piutang: ${title} · ${contactName}`;
}

export async function resolveDebtPocket(
  db: DbClient,
  params: {
    companyId: string;
    accountId: string;
    allocationCategoryId?: string | null;
  }
) {
  return resolvePocketForAccount(db, {
    companyId: params.companyId,
    accountId: params.accountId,
    allocationCategoryId: params.allocationCategoryId,
    requireForMulti: true,
  });
}

export async function createOpeningTransaction(
  db: DbClient,
  params: {
    companyId: string;
    userId: string;
    debtType: DebtType;
    title: string;
    contactName: string;
    amount: number;
    issueDate: Date;
    accountId: string;
    categoryId: string;
    allocationCategoryId?: string | null;
  }
) {
  const pocket = await resolveDebtPocket(db, {
    companyId: params.companyId,
    accountId: params.accountId,
    allocationCategoryId: params.allocationCategoryId,
  });
  if (!pocket.ok) {
    throw new Error(pocket.error);
  }

  const createdTx = await db.transaction.create({
    data: {
      date: params.issueDate,
      amount: params.amount,
      description: openingTxDescription(params.debtType, params.title, params.contactName),
      type: openingTxType(params.debtType),
      categoryId: params.categoryId,
      accountId: params.accountId,
      allocationCategoryId: pocket.allocationCategoryId,
      companyId: params.companyId,
      createdById: params.userId,
    },
  });

  await syncLedgerForTransaction(db, createdTx);
  return createdTx;
}

export async function syncOpeningTransaction(
  db: DbClient,
  params: {
    openingTransactionId: string;
    companyId: string;
    debtType: DebtType;
    title: string;
    contactName: string;
    amount: number;
    issueDate: Date;
    accountId: string;
    categoryId: string;
    allocationCategoryId?: string | null;
  }
) {
  const pocket = await resolveDebtPocket(db, {
    companyId: params.companyId,
    accountId: params.accountId,
    allocationCategoryId: params.allocationCategoryId,
  });
  if (!pocket.ok) {
    throw new Error(pocket.error);
  }

  const updated = await db.transaction.update({
    where: { id: params.openingTransactionId },
    data: {
      date: params.issueDate,
      amount: params.amount,
      description: openingTxDescription(params.debtType, params.title, params.contactName),
      type: openingTxType(params.debtType),
      categoryId: params.categoryId,
      accountId: params.accountId,
      allocationCategoryId: pocket.allocationCategoryId,
    },
  });

  await syncLedgerForTransaction(db, updated);
  return updated;
}

export async function resolveOpeningCategoryId(companyId: string, debtType: DebtType) {
  const categories = await ensureDebtOpeningCategories(companyId);
  return debtType === 'UTANG' ? categories.incomeCategoryId : categories.expenseCategoryId;
}

export async function removeOpeningTransaction(db: DbClient, openingTransactionId: string | null) {
  if (!openingTransactionId) return;
  await removeLedgerForTransaction(db, openingTransactionId);
  await db.transaction.delete({ where: { id: openingTransactionId } }).catch(() => null);
}

const debtAccountSelect = { id: true, name: true, type: true } as const;
const pocketSelect = { id: true, name: true, color: true } as const;

export const debtListInclude = {
  contact: true,
  account: { select: debtAccountSelect },
  openingTransaction: {
    select: {
      id: true,
      allocationCategoryId: true,
      allocationCategory: { select: pocketSelect },
    },
  },
  payments: { select: { amount: true } },
} satisfies Prisma.DebtInclude;

export const debtDetailInclude = {
  contact: true,
  account: { select: debtAccountSelect },
  openingTransaction: {
    select: {
      id: true,
      allocationCategoryId: true,
      allocationCategory: { select: pocketSelect },
    },
  },
  payments: {
    include: {
      account: true,
      transaction: {
        select: {
          id: true,
          allocationCategoryId: true,
          allocationCategory: { select: pocketSelect },
        },
      },
    },
    orderBy: { date: 'desc' as const },
  },
} satisfies Prisma.DebtInclude;

export function serializeDebt<
  T extends {
    amount: number;
    payments: { amount: number }[];
    status: string;
  },
>(debt: T) {
  const paidAmount = debt.payments.reduce((sum, p) => sum + p.amount, 0);
  const remainingAmount = Math.max(0, debt.amount - paidAmount);
  return {
    ...debt,
    paidAmount,
    remainingAmount,
    status: computeDebtStatus(debt.amount, paidAmount, debt.status),
  };
}
