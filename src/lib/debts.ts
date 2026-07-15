import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ensureDebtOpeningCategories } from '@/lib/bootstrap-company';
import {
  allocatePaymentToInstallments,
  buildFlatSchedule,
  computeInstallmentStatus,
  isInterestPeriod,
  normalizeTenorMonths,
  rebuildInstallmentPaidAmounts,
  type InterestPeriod,
} from '@/lib/debt-schedule';
import {
  removeLedgerForTransaction,
  resolvePocketForAccount,
} from '@/lib/allocation-pockets';

export type DebtType = 'UTANG' | 'PIUTANG';
export type DebtStatus = 'OPEN' | 'PARTIAL' | 'PAID' | 'CANCELED';

type DbClient = PrismaClient | Prisma.TransactionClient;

export function debtPayableAmount(debt: { amount: number; totalPayable?: number | null }): number {
  const payable = debt.totalPayable;
  if (typeof payable === 'number' && Number.isFinite(payable) && payable > 0) {
    return payable;
  }
  return debt.amount;
}

export function computeDebtStatus(payable: number, paid: number, current?: string): DebtStatus {
  if (current === 'CANCELED') return 'CANCELED';
  if (paid <= 0) return 'OPEN';
  if (paid + 0.0001 >= payable) return 'PAID';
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
      installments: {
        where: { status: { in: ['OPEN', 'PARTIAL'] } },
        select: { dueDate: true, amountDue: true, paidAmount: true },
        orderBy: { sequence: 'asc' },
        take: 1,
      },
    },
  });

  let outstandingUtang = 0;
  let outstandingPiutang = 0;
  let dueSoonCount = 0;
  const soon = new Date();
  soon.setDate(soon.getDate() + 7);

  for (const debt of debts) {
    const paid = debt.payments.reduce((sum, p) => sum + p.amount, 0);
    const remaining = Math.max(0, debtPayableAmount(debt) - paid);
    if (debt.type === 'UTANG') outstandingUtang += remaining;
    else outstandingPiutang += remaining;

    const nextInstallment = debt.installments[0];
    const dueCheck = nextInstallment?.dueDate || debt.dueDate;
    if (dueCheck && dueCheck <= soon && remaining > 0) dueSoonCount += 1;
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

  // Utang/piutang hanya menggerakkan saldo rekening — tidak masuk ledger kantong / Laba Rugi
  await removeLedgerForTransaction(db, createdTx.id);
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

  await removeLedgerForTransaction(db, updated.id);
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

export function parseDebtScheduleInput(body: {
  tenorMonths?: unknown;
  interestRatePercent?: unknown;
  interestPeriod?: unknown;
  amount: number;
  issueDate: Date;
  dueDate?: Date | null;
}) {
  const rateRaw = Number(body.interestRatePercent ?? 0);
  const interestRatePercent =
    Number.isFinite(rateRaw) && rateRaw >= 0 ? rateRaw : 0;

  let interestPeriod: InterestPeriod = 'MONTHLY';
  if (body.interestPeriod != null) {
    if (!isInterestPeriod(body.interestPeriod)) {
      throw new Error('Periode bunga tidak valid');
    }
    interestPeriod = body.interestPeriod;
  }

  const tenorRaw =
    body.tenorMonths === null || body.tenorMonths === '' || body.tenorMonths === undefined
      ? interestRatePercent > 0
        ? 1
        : null
      : Number(body.tenorMonths);

  const hasSchedule =
    tenorRaw != null && Number.isFinite(tenorRaw) && Math.floor(tenorRaw) >= 1;

  if (!hasSchedule && interestRatePercent <= 0) {
    return {
      tenorMonths: null as number | null,
      interestRatePercent: 0,
      interestPeriod: 'MONTHLY' as InterestPeriod,
      totalInterest: 0,
      totalPayable: body.amount,
      dueDate: body.dueDate ?? null,
      installments: [] as ReturnType<typeof buildFlatSchedule>['installments'],
    };
  }

  const schedule = buildFlatSchedule({
    principal: body.amount,
    ratePercent: interestRatePercent,
    period: interestPeriod,
    tenorMonths: hasSchedule ? tenorRaw : 1,
    issueDate: body.issueDate,
  });

  return {
    tenorMonths: schedule.tenorMonths,
    interestRatePercent,
    interestPeriod,
    totalInterest: schedule.totalInterest,
    totalPayable: schedule.totalPayable,
    dueDate: body.dueDate ?? schedule.dueDate,
    installments: schedule.installments,
  };
}

export async function replaceDebtInstallments(
  db: DbClient,
  debtId: string,
  installments: ReturnType<typeof buildFlatSchedule>['installments']
) {
  await db.debtInstallment.deleteMany({ where: { debtId } });
  if (installments.length === 0) return;
  await db.debtInstallment.createMany({
    data: installments.map((row) => ({
      debtId,
      sequence: row.sequence,
      dueDate: row.dueDate,
      principalDue: row.principalDue,
      interestDue: row.interestDue,
      amountDue: row.amountDue,
      paidAmount: 0,
      status: 'OPEN',
    })),
  });
}

export async function applyPaymentAllocation(
  db: DbClient,
  debtId: string,
  paymentAmount: number,
  preferredInstallmentId?: string | null
) {
  const rows = await db.debtInstallment.findMany({
    where: { debtId },
    orderBy: { sequence: 'asc' },
    select: { id: true, sequence: true, amountDue: true, paidAmount: true },
  });

  if (rows.length === 0) {
    return { primaryInstallmentId: preferredInstallmentId || null };
  }

  const { updates, primaryInstallmentId } = allocatePaymentToInstallments(
    rows,
    paymentAmount,
    preferredInstallmentId
  );
  for (const u of updates) {
    await db.debtInstallment.update({
      where: { id: u.id },
      data: { paidAmount: u.paidAmount, status: u.status },
    });
  }
  return { primaryInstallmentId: preferredInstallmentId || primaryInstallmentId };
}

export async function resyncInstallmentsFromPayments(db: DbClient, debtId: string) {
  const [installments, payments] = await Promise.all([
    db.debtInstallment.findMany({
      where: { debtId },
      orderBy: { sequence: 'asc' },
      select: { id: true, sequence: true, amountDue: true, paidAmount: true },
    }),
    db.debtPayment.findMany({
      where: { debtId },
      select: { amount: true, installmentId: true },
    }),
  ]);

  if (installments.length === 0) return;

  const tagged = new Map<string, number>();
  let orphan = 0;
  for (const p of payments) {
    if (p.installmentId) {
      tagged.set(p.installmentId, (tagged.get(p.installmentId) || 0) + p.amount);
    } else {
      orphan += p.amount;
    }
  }

  const updates = rebuildInstallmentPaidAmounts(
    installments.map((r) => ({ ...r, paidAmount: 0 })),
    tagged,
    orphan
  );
  for (const u of updates) {
    await db.debtInstallment.update({
      where: { id: u.id },
      data: { paidAmount: u.paidAmount, status: u.status },
    });
  }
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
  installments: {
    select: {
      id: true,
      sequence: true,
      dueDate: true,
      amountDue: true,
      paidAmount: true,
      status: true,
    },
    orderBy: { sequence: 'asc' as const },
  },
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
  installments: {
    orderBy: { sequence: 'asc' as const },
  },
  payments: {
    include: {
      account: true,
      installment: { select: { id: true, sequence: true } },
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
    totalPayable?: number | null;
    totalInterest?: number | null;
    payments: { amount: number }[];
    status: string;
    installments?: {
      id: string;
      sequence: number;
      dueDate: Date | string;
      amountDue: number;
      paidAmount: number;
      status: string;
      principalDue?: number;
      interestDue?: number;
    }[];
  },
>(debt: T) {
  const paidAmount = debt.payments.reduce((sum, p) => sum + p.amount, 0);
  const totalPayable = debtPayableAmount(debt);
  const remainingAmount = Math.max(0, totalPayable - paidAmount);
  const nextInstallment =
    debt.installments?.find((i) => i.status === 'OPEN' || i.status === 'PARTIAL') || null;

  return {
    ...debt,
    totalPayable,
    totalInterest: debt.totalInterest ?? 0,
    paidAmount,
    remainingAmount,
    nextInstallment,
    status: computeDebtStatus(totalPayable, paidAmount, debt.status),
  };
}

export { normalizeTenorMonths, computeInstallmentStatus };
