import { prisma } from '@/lib/prisma';

export type DebtType = 'UTANG' | 'PIUTANG';
export type DebtStatus = 'OPEN' | 'PARTIAL' | 'PAID' | 'CANCELED';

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

export function serializeDebt<T extends {
  amount: number;
  payments: { amount: number }[];
  status: string;
}>(debt: T) {
  const paidAmount = debt.payments.reduce((sum, p) => sum + p.amount, 0);
  const remainingAmount = Math.max(0, debt.amount - paidAmount);
  return {
    ...debt,
    paidAmount,
    remainingAmount,
    status: computeDebtStatus(debt.amount, paidAmount, debt.status),
  };
}
