import { format } from 'date-fns';
import { computeAccountBalances } from '@/lib/accounts';
import {
  ensureLedgersBackfilled,
  getPocketBalances,
  type PocketBalance,
} from '@/lib/allocation-pockets';

export type AllocationRow = {
  id: string;
  name: string;
  color: string | null;
  percentage: number;
  /** Saldo kantong virtual (carryover) */
  pocketBalance: number;
  monthIn: number;
  monthOut: number;
  accountId: string | null;
  accountName: string | null;
  accountBalance: number | null;
  /** accountBalance - pocketBalance */
  difference: number | null;
  expenseCategories: { id: string; name: string; color: string | null }[];
};

export type AccountAllocationSummary = {
  accountId: string;
  accountName: string;
  accountColor: string | null;
  balance: number;
  /** Sum of linked pocket balances */
  pocketTotal: number;
  difference: number;
  linkedAllocations: { name: string; amount: number; color: string | null }[];
};

export type TransferRecommendation = {
  fromAccountId: string;
  fromAccountName: string;
  fromAccountColor: string | null;
  toAccountId: string;
  toAccountName: string;
  toAccountColor: string | null;
  amount: number;
  reason: string;
};

export type AllocationInsights = {
  period: string;
  totalIncome: number;
  totalPocketBalance: number;
  allocations: AllocationRow[];
  accountSummaries: AccountAllocationSummary[];
  recommendations: TransferRecommendation[];
  pockets: PocketBalance[];
};

const EPS = 1;

export async function computeAllocationInsights(companyId: string): Promise<AllocationInsights> {
  await ensureLedgersBackfilled(companyId);

  const period = format(new Date(), 'yyyy-MM');
  const accountBalances = await computeAccountBalances(companyId);
  const balanceByAccountId = new Map(accountBalances.map((a) => [a.id, a]));
  const balanceMap = new Map(accountBalances.map((a) => [a.id, a.balance]));

  const pockets = await getPocketBalances(companyId, {
    period,
    accountBalances: balanceMap,
  });

  // Current month income for context display
  const { prisma } = await import('@/lib/prisma');
  const { startOfMonth, endOfMonth } = await import('date-fns');
  const now = new Date();
  const incomeAgg = await prisma.transaction.aggregate({
    _sum: { amount: true },
    where: {
      companyId,
      type: 'INCOME',
      date: { gte: startOfMonth(now), lte: endOfMonth(now) },
    },
  });
  const totalIncome = incomeAgg._sum.amount || 0;

  const allocations: AllocationRow[] = pockets.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    percentage: p.percentage,
    pocketBalance: p.balance,
    monthIn: p.monthIn,
    monthOut: p.monthOut,
    accountId: p.accountId,
    accountName: p.accountName,
    accountBalance: p.accountBalance,
    difference: p.difference,
    expenseCategories: p.expenseCategories,
  }));

  const totalPocketBalance = allocations.reduce((s, a) => s + a.pocketBalance, 0);

  // Aggregate by linked account: compare real account balance vs sum of pocket balances linked to it
  const byAccount = new Map<
    string,
    {
      accountId: string;
      accountName: string;
      accountColor: string | null;
      balance: number;
      pocketTotal: number;
      linkedAllocations: AccountAllocationSummary['linkedAllocations'];
    }
  >();

  for (const alloc of allocations) {
    if (!alloc.accountId) continue;
    const acc = balanceByAccountId.get(alloc.accountId);
    const existing = byAccount.get(alloc.accountId) || {
      accountId: alloc.accountId,
      accountName: alloc.accountName || acc?.name || 'Rekening',
      accountColor: acc?.color ?? null,
      balance: acc?.balance ?? 0,
      pocketTotal: 0,
      linkedAllocations: [],
    };
    existing.pocketTotal += alloc.pocketBalance;
    existing.linkedAllocations.push({
      name: alloc.name,
      amount: alloc.pocketBalance,
      color: alloc.color,
    });
    byAccount.set(alloc.accountId, existing);
  }

  const accountSummaries: AccountAllocationSummary[] = Array.from(byAccount.values()).map(
    (row) => ({
      ...row,
      difference: row.balance - row.pocketTotal,
    })
  );

  const recommendations = buildTransferRecommendations(accountSummaries, accountBalances);

  return {
    period,
    totalIncome,
    totalPocketBalance,
    allocations,
    accountSummaries,
    recommendations,
    pockets,
  };
}

function buildTransferRecommendations(
  summaries: AccountAllocationSummary[],
  allAccounts: { id: string; name: string; color: string | null; balance: number }[]
): TransferRecommendation[] {
  type Pool = {
    accountId: string;
    accountName: string;
    accountColor: string | null;
    amount: number;
  };

  // Account has more cash than linked pocket totals → surplus that could fund underfunded accounts
  // Account has less cash than pocket needs → deficit
  const deficits: Pool[] = summaries
    .filter((s) => s.difference < -EPS)
    .map((s) => ({
      accountId: s.accountId,
      accountName: s.accountName,
      accountColor: s.accountColor,
      amount: Math.abs(s.difference),
    }))
    .sort((a, b) => b.amount - a.amount);

  if (deficits.length === 0) return [];

  const surplusFromLinked: Pool[] = summaries
    .filter((s) => s.difference > EPS)
    .map((s) => ({
      accountId: s.accountId,
      accountName: s.accountName,
      accountColor: s.accountColor,
      amount: s.difference,
    }));

  const linkedIds = new Set(summaries.map((s) => s.accountId));
  const surplusFromUnlinked: Pool[] = allAccounts
    .filter((a) => !linkedIds.has(a.id) && a.balance > EPS)
    .map((a) => ({
      accountId: a.id,
      accountName: a.name,
      accountColor: a.color,
      amount: a.balance,
    }));

  const surpluses = [...surplusFromLinked, ...surplusFromUnlinked].sort((a, b) => b.amount - a.amount);

  const recommendations: TransferRecommendation[] = [];
  let si = 0;
  let di = 0;

  while (si < surpluses.length && di < deficits.length) {
    const from = surpluses[si];
    const to = deficits[di];
    if (from.accountId === to.accountId) {
      si += 1;
      continue;
    }

    const amount = Math.min(from.amount, to.amount);
    if (amount <= EPS) {
      if (from.amount <= EPS) si += 1;
      if (to.amount <= EPS) di += 1;
      continue;
    }

    const fromWasUnlinked = !linkedIds.has(from.accountId);
    recommendations.push({
      fromAccountId: from.accountId,
      fromAccountName: from.accountName,
      fromAccountColor: from.accountColor,
      toAccountId: to.accountId,
      toAccountName: to.accountName,
      toAccountColor: to.accountColor,
      amount,
      reason: fromWasUnlinked
        ? `${from.accountName} punya dana tanpa kantong tertaut, sementara ${to.accountName} kurang dari total kantongnya`
        : `${from.accountName} kelebihan dibanding kantong, sementara ${to.accountName} masih kurang`,
    });

    from.amount -= amount;
    to.amount -= amount;
    if (from.amount <= EPS) si += 1;
    if (to.amount <= EPS) di += 1;
  }

  return recommendations;
}
