import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

/**
 * Filter transaksi yang bukan dari utang/piutang.
 * Transaksi utang tetap menggerakkan saldo rekening, tapi tidak masuk
 * pemasukan/pengeluaran/profit dashboard, laporan, dan daftar income/expense.
 */
export const excludeDebtTransactionWhere: Prisma.TransactionWhereInput = {
  debtPayment: { is: null },
  debtAsOpening: { is: null },
};

export function whereOperatingTransaction(
  base: Prisma.TransactionWhereInput
): Prisma.TransactionWhereInput {
  return {
    AND: [base, excludeDebtTransactionWhere],
  };
}

/** ID transaksi opening + pembayaran utang/piutang (untuk exclude yang lebih pasti). */
export async function getDebtTransactionIds(companyId: string): Promise<string[]> {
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

  return [
    ...openings.map((d) => d.openingTransactionId).filter((id): id is string => !!id),
    ...payments.map((p) => p.transactionId).filter((id): id is string => !!id),
  ];
}

export function whereOperatingTransactionStrict(
  base: Prisma.TransactionWhereInput,
  debtTransactionIds: string[]
): Prisma.TransactionWhereInput {
  return {
    AND: [
      base,
      excludeDebtTransactionWhere,
      ...(debtTransactionIds.length > 0 ? [{ id: { notIn: debtTransactionIds } }] : []),
    ],
  };
}
