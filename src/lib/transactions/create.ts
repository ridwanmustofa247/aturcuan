import { prisma } from '@/lib/prisma';
import {
  resolveExpenseAllocationCategory,
  syncLedgerForTransaction,
} from '@/lib/allocation-pockets';
import {
  requireTransactionQuota,
  type SubscriptionViolation,
} from '@/lib/subscription/enforce';
import { requireAccountWritable } from '@/lib/subscription/resource-lock';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';

export type CreateTransactionInput = {
  companyId: string;
  userId: string;
  date: Date | string;
  amount: number;
  description: string;
  type: 'INCOME' | 'EXPENSE' | string;
  categoryId: string;
  accountId: string;
  allocationCategoryId?: string | null;
  /** Income defaults to automatic pocket allocation unless explicitly disabled. */
  allocateIncome?: boolean;
  /** When false, multi-pocket expenses without pick split by % (debt/WhatsApp). Default true for UI. */
  requireExpensePocket?: boolean;
};

export type CreateTransactionResult =
  | {
      ok: true;
      transaction: Awaited<ReturnType<typeof createTransactionRecord>>;
    }
  | {
      ok: false;
      error: string;
      status: number;
      violation?: SubscriptionViolation;
    };

async function createTransactionRecord(input: CreateTransactionInput) {
  return prisma.$transaction(async (db) => {
    let resolvedPocketId: string | null = null;

    if (input.type === 'EXPENSE') {
      const pocketResult = await resolveExpenseAllocationCategory(db, {
        companyId: input.companyId,
        accountId: input.accountId,
        allocationCategoryId: input.allocationCategoryId,
        requireForMulti: input.requireExpensePocket !== false,
      });
      if (!pocketResult.ok) {
        throw new Error(pocketResult.error);
      }
      resolvedPocketId = pocketResult.allocationCategoryId;
    }

    const created = await db.transaction.create({
      data: {
        date: new Date(input.date),
        amount: Number(input.amount),
        description: input.description,
        type: input.type,
        categoryId: input.categoryId,
        accountId: input.accountId,
        allocationCategoryId: input.type === 'EXPENSE' ? resolvedPocketId : null,
        companyId: input.companyId,
        createdById: input.userId,
      },
      include: {
        category: true,
        account: true,
        allocationCategory: { select: { id: true, name: true, color: true } },
      },
    });

    await syncLedgerForTransaction(db, created, {
      allocateIncome: input.type === 'INCOME' ? input.allocateIncome !== false : undefined,
    });
    return db.transaction.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        category: true,
        account: true,
        allocationCategory: { select: { id: true, name: true, color: true } },
        incomeAllocationPlan: { select: { mode: true } },
      },
    });
  });
}

export async function createTransaction(
  input: CreateTransactionInput
): Promise<CreateTransactionResult> {
  const {
    companyId,
    userId,
    date,
    amount,
    description,
    type,
    categoryId,
    accountId,
    allocationCategoryId,
    allocateIncome,
    requireExpensePocket,
  } = input;

  if (!date || amount == null || !description || !type || !categoryId || !accountId) {
    return { ok: false, error: 'Data tidak lengkap', status: 400 };
  }

  if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    return { ok: false, error: 'Jumlah tidak valid', status: 400 };
  }

  const quotaViolation = await requireTransactionQuota(companyId);
  if (quotaViolation) {
    return {
      ok: false,
      error: quotaViolation.message,
      status: 403,
      violation: quotaViolation,
    };
  }

  const account = await prisma.account.findFirst({
    where: { id: accountId, companyId },
  });
  if (!account) {
    return { ok: false, error: 'Rekening tidak valid', status: 400 };
  }

  const lockViolation = await requireAccountWritable(companyId, accountId);
  if (lockViolation) {
    return {
      ok: false,
      error: lockViolation.message,
      status: 403,
      violation: lockViolation,
    };
  }

  const category = await prisma.category.findFirst({
    where: { id: categoryId, companyId },
  });
  if (!category) {
    return { ok: false, error: 'Kategori tidak valid', status: 400 };
  }

  try {
    const transaction = await createTransactionRecord({
      companyId,
      userId,
      date,
      amount: Number(amount),
      description,
      type,
      categoryId,
      accountId,
      allocationCategoryId,
      allocateIncome,
      requireExpensePocket,
    });
    await invalidateCompanyData(companyId);
    return { ok: true, transaction };
  } catch (error) {
    if (error instanceof Error && error.message.includes('kantong')) {
      return { ok: false, error: error.message, status: 400 };
    }
    console.error('[createTransaction]', error);
    return { ok: false, error: 'Internal Server Error', status: 500 };
  }
}
