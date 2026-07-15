import { prisma } from '@/lib/prisma';
import { syncLedgerForTransaction } from '@/lib/allocation-pockets';
import {
  requireTransactionQuota,
  type SubscriptionViolation,
} from '@/lib/subscription/enforce';

export type CreateTransactionInput = {
  companyId: string;
  userId: string;
  date: Date | string;
  amount: number;
  description: string;
  type: 'INCOME' | 'EXPENSE' | string;
  categoryId: string;
  accountId: string;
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
    const created = await db.transaction.create({
      data: {
        date: new Date(input.date),
        amount: Number(input.amount),
        description: input.description,
        type: input.type,
        categoryId: input.categoryId,
        accountId: input.accountId,
        companyId: input.companyId,
        createdById: input.userId,
      },
      include: { category: true, account: true },
    });

    await syncLedgerForTransaction(db, created);
    return created;
  });
}

export async function createTransaction(
  input: CreateTransactionInput
): Promise<CreateTransactionResult> {
  const { companyId, userId, date, amount, description, type, categoryId, accountId } = input;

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
    });
    return { ok: true, transaction };
  } catch (error) {
    console.error('[createTransaction]', error);
    return { ok: false, error: 'Internal Server Error', status: 500 };
  }
}
