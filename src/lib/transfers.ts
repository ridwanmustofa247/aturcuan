import type { Prisma } from '@prisma/client';
import { computeAccountBalances } from '@/lib/accounts';
import { computeAllocationInsights } from '@/lib/allocation-insights';
import { resolvePocketForAccount } from '@/lib/allocation-pockets';
import { ALLOCATION_TRANSFER_PURPOSE } from '@/lib/allocation-tracking';
import type { TransferRecommendation } from '@/lib/allocation-transfer-recommendations';
import { prisma } from '@/lib/prisma';
import { requireAccountsWritable } from '@/lib/subscription/resource-lock';
import { formatCurrency } from '@/lib/utils';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';

export type CreateTransferInput = {
  companyId: string;
  userId: string;
  date: Date | string;
  amount: number;
  description?: string | null;
  fromAccountId: string;
  toAccountId: string;
  fromAllocationCategoryId?: string | null;
  requireSourcePocket?: boolean;
  recommendationId?: string | null;
};

export type TransferServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string; status: number; code?: string };

export async function createAccountTransfer(
  input: CreateTransferInput
): Promise<TransferServiceResult<Awaited<ReturnType<typeof createTransferRecord>>>> {
  const amount = Number(input.amount);
  if (!input.date || !input.fromAccountId || !input.toAccountId) {
    return { ok: false, error: 'Data transfer tidak lengkap', status: 400 };
  }
  if (input.fromAccountId === input.toAccountId) {
    return { ok: false, error: 'Rekening asal dan tujuan harus berbeda', status: 400 };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Jumlah transfer harus lebih dari 0', status: 400 };
  }

  const lock = await requireAccountsWritable(input.companyId, [
    input.fromAccountId,
    input.toAccountId,
  ]);
  if (lock) {
    return { ok: false, error: lock.message, status: 403, code: lock.code };
  }

  const [fromAccount, toAccount] = await Promise.all([
    prisma.account.findFirst({
      where: { id: input.fromAccountId, companyId: input.companyId },
    }),
    prisma.account.findFirst({
      where: { id: input.toAccountId, companyId: input.companyId },
    }),
  ]);
  if (!fromAccount || !toAccount) {
    return { ok: false, error: 'Rekening tidak valid', status: 400 };
  }

  const sourcePocket = await resolvePocketForAccount(prisma, {
    companyId: input.companyId,
    accountId: input.fromAccountId,
    allocationCategoryId: input.fromAllocationCategoryId,
    requireForMulti: input.requireSourcePocket,
  });
  if (!sourcePocket.ok) {
    return { ok: false, error: sourcePocket.error, status: 400 };
  }
  let recommendation: TransferRecommendation | null = null;
  if (input.recommendationId) {
    const insights = await computeAllocationInsights(input.companyId);
    recommendation =
      insights.recommendations.find((item) => item.id === input.recommendationId) ?? null;
    if (
      !recommendation ||
      recommendation.fromAccountId !== input.fromAccountId ||
      recommendation.toAccountId !== input.toAccountId
    ) {
      return {
        ok: false,
        error: 'Saran transfer sudah berubah. Muat ulang lalu pilih saran terbaru.',
        status: 409,
        code: 'ALLOCATION_RECOMMENDATION_STALE',
      };
    }
    if (Math.round(amount) > Math.round(recommendation.amount)) {
      return {
        ok: false,
        error: `Nominal melebihi saran terbaru (${formatCurrency(recommendation.amount)})`,
        status: 409,
        code: 'ALLOCATION_RECOMMENDATION_EXCEEDED',
      };
    }
  }

  const balances = await computeAccountBalances(input.companyId);
  const fromBalance = balances.find((account) => account.id === input.fromAccountId)?.balance ?? 0;
  if (Math.round(amount) > Math.round(fromBalance)) {
    return {
      ok: false,
      error: `Jumlah transfer melebihi saldo ${fromAccount.name} (${formatCurrency(fromBalance)})`,
      status: 400,
    };
  }

  const transfer = await createTransferRecord({
    ...input,
    amount,
    fromAllocationCategoryId: sourcePocket.allocationCategoryId,
    recommendation,
    description:
      input.description?.trim() ||
      recommendation?.reason ||
      `Transfer ${fromAccount.name} → ${toAccount.name}`,
  });
  await invalidateCompanyData(input.companyId);
  return { ok: true, value: transfer };
}

async function createTransferRecord(
  input: CreateTransferInput & {
    description: string;
    recommendation: TransferRecommendation | null;
  }
) {
  return prisma.accountTransfer.create({
    data: {
      date: new Date(input.date),
      amount: input.amount,
      description: input.description,
      fromAccountId: input.fromAccountId,
      toAccountId: input.toAccountId,
      companyId: input.companyId,
      createdById: input.userId,
      fromAllocationCategoryId: input.fromAllocationCategoryId,
      purpose: input.recommendation
        ? ALLOCATION_TRANSFER_PURPOSE.RECOMMENDATION
        : ALLOCATION_TRANSFER_PURPOSE.GENERAL,
      recommendationId: input.recommendation?.id ?? null,
      recommendationAmount: input.recommendation?.amount ?? null,
      recommendationDetails: input.recommendation
        ? (input.recommendation.calculation as unknown as Prisma.InputJsonValue)
        : undefined,
    },
    include: {
      fromAccount: { select: { id: true, name: true, color: true } },
      toAccount: { select: { id: true, name: true, color: true } },
      fromAllocationCategory: { select: { id: true, name: true, color: true } },
    },
  });
}

export async function deleteAccountTransfer(
  companyId: string,
  transferId: string
): Promise<
  TransferServiceResult<{
    id: string;
    date: Date;
    amount: number;
    description: string | null;
    fromAccountId: string;
    toAccountId: string;
    companyId: string;
    createdById: string;
    fromAllocationCategoryId: string | null;
    purpose: string | null;
    recommendationId: string | null;
    recommendationAmount: number | null;
    recommendationDetails: Prisma.JsonValue | null;
    createdAt: Date;
    fromAccount: { name: string };
    toAccount: { name: string };
    fromAllocationCategory: { name: string } | null;
  }>
> {
  const existing = await prisma.accountTransfer.findFirst({
    where: { id: transferId, companyId },
    select: {
      id: true,
      date: true,
      amount: true,
      description: true,
      fromAccountId: true,
      toAccountId: true,
      companyId: true,
      createdById: true,
      fromAllocationCategoryId: true,
      purpose: true,
      recommendationId: true,
      recommendationAmount: true,
      recommendationDetails: true,
      createdAt: true,
      fromAccount: { select: { name: true } },
      toAccount: { select: { name: true } },
      fromAllocationCategory: { select: { name: true } },
    },
  });
  if (!existing) {
    return { ok: false, error: 'Transfer tidak ditemukan', status: 404 };
  }
  if (existing.purpose?.startsWith('POCKET_ADVANCE_')) {
    return {
      ok: false,
      error: 'Transfer sistem talangan hanya dapat dikoreksi dari detail talangan',
      status: 409,
      code: 'SYSTEM_TRANSFER_LOCKED',
    };
  }

  const lock = await requireAccountsWritable(companyId, [
    existing.fromAccountId,
    existing.toAccountId,
  ]);
  if (lock) {
    return { ok: false, error: lock.message, status: 403, code: lock.code };
  }

  await prisma.accountTransfer.delete({ where: { id: existing.id } });
  await invalidateCompanyData(companyId);
  return { ok: true, value: existing };
}
