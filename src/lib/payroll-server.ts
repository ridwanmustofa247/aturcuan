import 'server-only';

import { prisma } from '@/lib/prisma';
import { Prisma, type PayrollRun, type PrismaClient } from '@prisma/client';
import { startOfMonth, endOfMonth } from 'date-fns';
import {
  removeLedgerForTransaction,
  resolvePocketForAccount,
  syncLedgerForTransaction,
} from '@/lib/allocation-pockets';

type DbClient = PrismaClient | Prisma.TransactionClient;

export class PayrollActionError extends Error {
  constructor(
    message: string,
    readonly status = 409,
    readonly code = 'PAYROLL_STATE_CONFLICT'
  ) {
    super(message);
  }
}

function isRetryableTransactionError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2034' || error.code === 'P2028')
  );
}

async function serializablePayrollTransaction<T>(
  work: (db: Prisma.TransactionClient) => Promise<T>
) {
  let latestError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: 20_000,
      });
    } catch (error) {
      latestError = error;
      if (!isRetryableTransactionError(error) || attempt === 2) throw error;
    }
  }
  throw latestError;
}

async function ensurePayrollExpenseCategory(db: DbClient, companyId: string) {
  const existing = await db.category.findFirst({
    where: { companyId, name: 'Gaji Karyawan', type: 'EXPENSE' },
  });
  if (existing) return existing.id;

  const created = await db.category.create({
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

export async function payPayrollRunAtomically(input: {
  id: string;
  companyId: string;
  userId: string;
  accountId: string;
  allocationCategoryId?: string | null;
  payDate?: Date;
  transactionLimit: number | null;
}) {
  return serializablePayrollTransaction(async (db) => {
    const claimed = await db.payrollRun.updateMany({
      where: { id: input.id, companyId: input.companyId, status: 'DRAFT' },
      data: { status: 'PROCESSING' },
    });
    if (claimed.count !== 1) {
      const existing = await db.payrollRun.findFirst({
        where: { id: input.id, companyId: input.companyId },
        select: { status: true },
      });
      if (!existing) {
        throw new PayrollActionError('Gajian tidak ditemukan', 404, 'PAYROLL_NOT_FOUND');
      }
      throw new PayrollActionError('Gajian ini sudah diproses atau sedang diproses');
    }

    const run = await db.payrollRun.findFirstOrThrow({
      where: { id: input.id, companyId: input.companyId },
      include: { items: { include: { employee: true, lines: true } } },
    });
    const payableItems = run.items.filter((item) => item.netAmount > 0);
    if (run.items.length === 0) {
      throw new PayrollActionError('Tidak ada item gaji', 400, 'EMPTY_PAYROLL');
    }
    if (payableItems.length === 0) {
      throw new PayrollActionError(
        'Semua netto 0 — tidak ada yang dibayar',
        400,
        'EMPTY_PAYROLL'
      );
    }

    const payDate = input.payDate ?? run.payDate;
    if (Number.isNaN(payDate.getTime())) {
      throw new PayrollActionError('Tanggal bayar tidak valid', 400, 'INVALID_PAY_DATE');
    }

    const account = await db.account.findFirst({
      where: { id: input.accountId, companyId: input.companyId },
      select: { id: true, name: true },
    });
    if (!account) {
      throw new PayrollActionError('Rekening tidak valid', 400, 'INVALID_ACCOUNT');
    }

    const pocket = await resolvePayrollPocket(db, {
      companyId: input.companyId,
      accountId: account.id,
      allocationCategoryId: input.allocationCategoryId,
    });
    if (!pocket.ok) {
      throw new PayrollActionError(pocket.error, 400, 'INVALID_POCKET');
    }

    const now = new Date();
    const transactionCount = await db.transaction.count({
      where: {
        companyId: input.companyId,
        date: { gte: startOfMonth(now), lte: endOfMonth(now) },
      },
    });
    if (
      input.transactionLimit !== null &&
      transactionCount + payableItems.length > input.transactionLimit
    ) {
      throw new PayrollActionError(
        `Butuh ${payableItems.length} transaksi gaji, sisa kuota bulan ini ${Math.max(0, input.transactionLimit - transactionCount)}. Upgrade ke Pro untuk unlimited.`,
        403,
        'TRANSACTION_LIMIT'
      );
    }

    const categoryId = await ensurePayrollExpenseCategory(db, input.companyId);
    for (const item of payableItems) {
      const transaction = await createPayrollExpenseTransaction(db, {
        companyId: input.companyId,
        userId: input.userId,
        employeeName: item.employee.name,
        period: run.period,
        amount: item.netAmount,
        payDate,
        accountId: account.id,
        allocationCategoryId: pocket.allocationCategoryId,
        categoryId,
      });
      const linked = await db.payrollItem.updateMany({
        where: {
          id: item.id,
          payrollRunId: run.id,
          companyId: input.companyId,
          transactionId: null,
        },
        data: { transactionId: transaction.id },
      });
      if (linked.count !== 1) {
        throw new PayrollActionError('Item gaji berubah saat pembayaran diproses');
      }
    }

    const finalized = await db.payrollRun.updateMany({
      where: {
        id: run.id,
        companyId: input.companyId,
        status: 'PROCESSING',
      },
      data: {
        status: 'PAID',
        payDate,
        accountId: account.id,
        allocationCategoryId: pocket.allocationCategoryId,
      },
    });
    if (finalized.count !== 1) {
      throw new PayrollActionError('Status gajian berubah saat pembayaran diproses');
    }

    const updated = await db.payrollRun.findFirstOrThrow({
      where: { id: run.id, companyId: input.companyId },
      include: payrollRunInclude,
    });
    return { run: updated, accountName: account.name, payableCount: payableItems.length };
  });
}

export async function updateDraftPayrollRunAtomically(
  input: { id: string; companyId: string },
  mutate: (db: Prisma.TransactionClient, run: PayrollRun) => Promise<void>
) {
  return serializablePayrollTransaction(async (db) => {
    const claimed = await db.payrollRun.updateMany({
      where: { id: input.id, companyId: input.companyId, status: 'DRAFT' },
      data: { status: 'EDITING' },
    });
    if (claimed.count !== 1) {
      const existing = await db.payrollRun.findFirst({
        where: { id: input.id, companyId: input.companyId },
        select: { status: true },
      });
      if (!existing) {
        throw new PayrollActionError('Gajian tidak ditemukan', 404, 'PAYROLL_NOT_FOUND');
      }
      throw new PayrollActionError('Hanya draft yang bisa diedit', 409);
    }

    const run = await db.payrollRun.findFirstOrThrow({
      where: { id: input.id, companyId: input.companyId },
    });
    await mutate(db, run);

    const released = await db.payrollRun.updateMany({
      where: { id: run.id, companyId: input.companyId, status: 'EDITING' },
      data: { status: 'DRAFT' },
    });
    if (released.count !== 1) {
      throw new PayrollActionError('Status gajian berubah saat penyuntingan diproses');
    }

    return db.payrollRun.findFirstOrThrow({
      where: { id: run.id, companyId: input.companyId },
      include: payrollRunInclude,
    });
  });
}

export async function deletePayrollRunAtomically(input: {
  id: string;
  companyId: string;
}) {
  return serializablePayrollTransaction(async (db) => {
    const paidClaim = await db.payrollRun.updateMany({
      where: { id: input.id, companyId: input.companyId, status: 'PAID' },
      data: { status: 'CANCELING' },
    });

    if (paidClaim.count === 1) {
      const run = await db.payrollRun.findFirstOrThrow({
        where: { id: input.id, companyId: input.companyId },
        include: { items: true },
      });
      for (const item of run.items) {
        if (!item.transactionId) continue;
        await removeLedgerForTransaction(db, item.transactionId);
        await db.payrollItem.updateMany({
          where: {
            id: item.id,
            payrollRunId: run.id,
            companyId: input.companyId,
            transactionId: item.transactionId,
          },
          data: { transactionId: null },
        });
        await db.transaction.deleteMany({
          where: { id: item.transactionId, companyId: input.companyId },
        });
      }

      const canceled = await db.payrollRun.updateMany({
        where: {
          id: run.id,
          companyId: input.companyId,
          status: 'CANCELING',
        },
        data: {
          status: 'CANCELED',
          accountId: null,
          allocationCategoryId: null,
        },
      });
      if (canceled.count !== 1) {
        throw new PayrollActionError('Status gajian berubah saat pembatalan diproses');
      }
      return { kind: 'canceled' as const, period: run.period };
    }

    const draft = await db.payrollRun.findFirst({
      where: { id: input.id, companyId: input.companyId, status: 'DRAFT' },
      select: { period: true },
    });
    if (draft) {
      const deleted = await db.payrollRun.deleteMany({
        where: { id: input.id, companyId: input.companyId, status: 'DRAFT' },
      });
      if (deleted.count !== 1) {
        throw new PayrollActionError('Status gajian berubah saat penghapusan diproses');
      }
      return { kind: 'deleted' as const, period: draft.period };
    }

    const existing = await db.payrollRun.findFirst({
      where: { id: input.id, companyId: input.companyId },
      select: { status: true, period: true },
    });
    if (!existing) {
      throw new PayrollActionError('Gajian tidak ditemukan', 404, 'PAYROLL_NOT_FOUND');
    }
    if (existing.status === 'CANCELED') {
      return { kind: 'canceled' as const, period: existing.period };
    }
    throw new PayrollActionError('Gajian sedang diproses; coba lagi sebentar');
  });
}
