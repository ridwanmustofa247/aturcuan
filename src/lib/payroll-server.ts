import 'server-only';

import { prisma } from '@/lib/prisma';
import type { Prisma, PrismaClient } from '@prisma/client';
import { resolvePocketForAccount, syncLedgerForTransaction } from '@/lib/allocation-pockets';

type DbClient = PrismaClient | Prisma.TransactionClient;

export async function ensurePayrollExpenseCategory(companyId: string) {
  const existing = await prisma.category.findFirst({
    where: { companyId, name: 'Gaji Karyawan', type: 'EXPENSE' },
  });
  if (existing) return existing.id;

  const created = await prisma.category.create({
    data: {
      companyId,
      name: 'Gaji Karyawan',
      type: 'EXPENSE',
      icon: 'Users',
      color: '#8b5cf6',
    },
  });
  return created.id;
}

export async function resolvePayrollPocket(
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

export const payrollItemInclude = {
  employee: true,
  lines: { orderBy: [{ kind: 'asc' as const }, { name: 'asc' as const }] },
  transaction: {
    select: {
      id: true,
      amount: true,
      date: true,
      allocationCategoryId: true,
      allocationCategory: { select: { id: true, name: true, color: true } },
    },
  },
} satisfies Prisma.PayrollItemInclude;

export const payrollRunInclude = {
  account: { select: { id: true, name: true, type: true, color: true } },
  allocationCategory: { select: { id: true, name: true, color: true } },
  items: {
    include: payrollItemInclude,
    orderBy: { employee: { name: 'asc' as const } },
  },
} satisfies Prisma.PayrollRunInclude;

export function serializePayrollRun(
  run: Prisma.PayrollRunGetPayload<{ include: typeof payrollRunInclude }>
) {
  const totalNet = run.items.reduce((s, i) => s + i.netAmount, 0);
  const totalGross = run.items.reduce((s, i) => s + i.grossAmount, 0);
  return {
    ...run,
    totalNet,
    totalGross,
    itemCount: run.items.length,
  };
}

export async function createPayrollExpenseTransaction(
  db: DbClient,
  params: {
    companyId: string;
    userId: string;
    employeeName: string;
    period: string;
    amount: number;
    payDate: Date;
    accountId: string;
    allocationCategoryId: string | null;
    categoryId: string;
  }
) {
  const pocket = await resolvePayrollPocket(db, {
    companyId: params.companyId,
    accountId: params.accountId,
    allocationCategoryId: params.allocationCategoryId,
  });
  if (!pocket.ok) {
    throw new Error(pocket.error);
  }

  const created = await db.transaction.create({
    data: {
      date: params.payDate,
      amount: params.amount,
      description: `Gaji: ${params.employeeName} · ${params.period}`,
      type: 'EXPENSE',
      categoryId: params.categoryId,
      accountId: params.accountId,
      allocationCategoryId: pocket.allocationCategoryId,
      companyId: params.companyId,
      createdById: params.userId,
    },
    include: {
      category: true,
      account: true,
      allocationCategory: { select: { id: true, name: true, color: true } },
    },
  });

  await syncLedgerForTransaction(db, created);
  return created;
}
