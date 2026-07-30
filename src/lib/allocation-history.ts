import 'server-only';

import { ALLOCATION_TRANSFER_PURPOSE, ensureAllocationTracking } from '@/lib/allocation-tracking';
import { prisma } from '@/lib/prisma';

export type AllocationHistoryIncomeItem = {
  id: string;
  kind: 'INCOME_ALLOCATION';
  date: Date;
  createdAt: Date;
  description: string;
  amount: number;
  sourceAccountId: string | null;
  sourceAccountName: string | null;
  mode: string;
  tracked: boolean;
  status: 'LOCKED';
  targets: {
    id: string;
    pocketName: string;
    pocketColor: string | null;
    targetAccountName: string | null;
    targetAccountColor: string | null;
    percentage: number;
    amount: number;
  }[];
};

export type AllocationHistoryTransferItem = {
  id: string;
  kind: 'ALLOCATION_TRANSFER';
  date: Date;
  createdAt: Date;
  description: string;
  amount: number;
  fromAccountName: string;
  fromAccountColor: string | null;
  toAccountName: string;
  toAccountColor: string | null;
  recommendationAmount: number | null;
  status: 'COMPLETED' | 'PARTIAL' | 'LEGACY';
};

export type AllocationHistoryItem =
  | AllocationHistoryIncomeItem
  | AllocationHistoryTransferItem;

const EPS = 1;

export async function getAllocationHistory(companyId: string, limit = 100) {
  await ensureAllocationTracking(companyId);
  const take = Math.max(10, Math.min(200, Math.round(limit)));

  const [plans, transfers, incomeTotal, transferTotal] = await Promise.all([
    prisma.incomeAllocationPlan.findMany({
      where: { companyId },
      include: {
        transaction: { select: { description: true } },
        targets: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take,
    }),
    prisma.accountTransfer.findMany({
      where: {
        companyId,
        purpose: {
          in: [
            ALLOCATION_TRANSFER_PURPOSE.RECOMMENDATION,
            ALLOCATION_TRANSFER_PURPOSE.LEGACY,
          ],
        },
      },
      include: {
        fromAccount: { select: { name: true, color: true } },
        toAccount: { select: { name: true, color: true } },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take,
    }),
    prisma.incomeAllocationPlan.aggregate({
      where: { companyId },
      _sum: { incomeAmount: true },
    }),
    prisma.accountTransfer.aggregate({
      where: {
        companyId,
        purpose: {
          in: [
            ALLOCATION_TRANSFER_PURPOSE.RECOMMENDATION,
            ALLOCATION_TRANSFER_PURPOSE.LEGACY,
          ],
        },
      },
      _sum: { amount: true },
    }),
  ]);

  const items: AllocationHistoryItem[] = [
    ...plans.map(
      (plan): AllocationHistoryIncomeItem => ({
        id: `income:${plan.id}`,
        kind: 'INCOME_ALLOCATION',
        date: plan.date,
        createdAt: plan.createdAt,
        description: plan.transaction.description,
        amount: plan.incomeAmount,
        sourceAccountId: plan.sourceAccountId,
        sourceAccountName: plan.sourceAccountName,
        mode: plan.mode,
        tracked: plan.tracked,
        status: 'LOCKED',
        targets: plan.targets.map((target) => ({
          id: target.id,
          pocketName: target.pocketName,
          pocketColor: target.pocketColor,
          targetAccountName: target.targetAccountName,
          targetAccountColor: target.targetAccountColor,
          percentage: target.percentage,
          amount: target.amount,
        })),
      })
    ),
    ...transfers.map(
      (transfer): AllocationHistoryTransferItem => ({
        id: `transfer:${transfer.id}`,
        kind: 'ALLOCATION_TRANSFER',
        date: transfer.date,
        createdAt: transfer.createdAt,
        description: transfer.description,
        amount: transfer.amount,
        fromAccountName: transfer.fromAccount.name,
        fromAccountColor: transfer.fromAccount.color,
        toAccountName: transfer.toAccount.name,
        toAccountColor: transfer.toAccount.color,
        recommendationAmount: transfer.recommendationAmount,
        status:
          transfer.purpose === ALLOCATION_TRANSFER_PURPOSE.LEGACY
            ? 'LEGACY'
            : transfer.recommendationAmount &&
                transfer.amount + EPS < transfer.recommendationAmount
              ? 'PARTIAL'
              : 'COMPLETED',
      })
    ),
  ]
    .sort((a, b) => {
      const dateDifference = b.date.getTime() - a.date.getTime();
      return dateDifference || b.createdAt.getTime() - a.createdAt.getTime();
    })
    .slice(0, take);

  return {
    items,
    totals: {
      income: incomeTotal._sum.incomeAmount ?? 0,
      transferred: transferTotal._sum.amount ?? 0,
    },
  };
}
