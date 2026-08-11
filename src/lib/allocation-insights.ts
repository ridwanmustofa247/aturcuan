import { format, startOfMonth, endOfMonth } from 'date-fns';
import { computeAccountBalances } from '@/lib/accounts';
import {
  ensureLedgersBackfilled,
  getPocketBalances,
  type PocketBalance,
} from '@/lib/allocation-pockets';
import {
  buildIncomeTransferRecommendations,
  type TransferRecommendation,
} from '@/lib/allocation-transfer-recommendations';
import {
  ALLOCATION_TRANSFER_PURPOSE,
  loadTrackedAllocationPositions,
} from '@/lib/allocation-tracking';
import {
  getPocketAdvanceRecommendations,
  type PocketAdvanceRecommendation,
} from '@/lib/pocket-advances';
import { prisma } from '@/lib/prisma';
import { whereOperatingTransaction } from '@/lib/transactions/filters';

export type { TransferRecommendation } from '@/lib/allocation-transfer-recommendations';

export type AllocationRow = {
  id: string;
  name: string;
  color: string | null;
  percentage: number;
  sharePercent: number;
  pocketBalance: number;
  monthIn: number;
  monthOut: number;
  accountId: string | null;
  accountName: string | null;
  accountBalance: number | null;
  difference: number | null;
  /** Ideal share of period income for this pocket */
  incomeTarget: number;
  /** Period income effect on linked account (income ± transfers), weighted for this pocket */
  incomeNet: number;
  /** incomeNet - incomeTarget; 0 when allocation/transfers already match */
  incomeSelisih: number;
};

export type AccountAllocationSummary = {
  accountId: string;
  accountName: string;
  accountColor: string | null;
  balance: number;
  targetFromIncome: number;
  pocketTotal: number;
  difference: number;
  linkedAllocations: { name: string; amount: number; color: string | null }[];
};

export type AllocationInsights = {
  period: string;
  totalIncome: number;
  totalPocketBalance: number;
  allocations: AllocationRow[];
  accountSummaries: AccountAllocationSummary[];
  recommendations: TransferRecommendation[];
  pocketAdvanceRecommendations: PocketAdvanceRecommendation[];
  pockets: PocketBalance[];
};

const EPS = 1;

export async function loadPeriodIncomeAndTransfers(
  companyId: string,
  periodStart: Date,
  periodEnd: Date
) {
  const [incomeTxs, transfers] = await Promise.all([
    prisma.transaction.findMany({
      where: whereOperatingTransaction({
        companyId,
        type: 'INCOME',
        date: { gte: periodStart, lte: periodEnd },
        accountId: { not: null },
      }),
      select: { accountId: true, amount: true, allocationCategoryId: true },
    }),
    prisma.accountTransfer.findMany({
      where: {
        companyId,
        date: { gte: periodStart, lte: periodEnd },
        purpose: {
          in: [
            ALLOCATION_TRANSFER_PURPOSE.RECOMMENDATION,
            ALLOCATION_TRANSFER_PURPOSE.LEGACY,
          ],
        },
      },
      select: { fromAccountId: true, toAccountId: true, amount: true },
    }),
  ]);

  const incomeByAccount = new Map<string, number>();
  /** Income yang harus di-split % antar rekening (bukan income terikat 1 kantong) */
  const splitIncomeByAccount = new Map<string, number>();

  for (const tx of incomeTxs) {
    if (!tx.accountId) continue;
    incomeByAccount.set(tx.accountId, (incomeByAccount.get(tx.accountId) || 0) + tx.amount);
    if (!tx.allocationCategoryId) {
      splitIncomeByAccount.set(
        tx.accountId,
        (splitIncomeByAccount.get(tx.accountId) || 0) + tx.amount
      );
    }
  }

  const transferInByAccount = new Map<string, number>();
  const transferOutByAccount = new Map<string, number>();
  for (const t of transfers) {
    transferOutByAccount.set(
      t.fromAccountId,
      (transferOutByAccount.get(t.fromAccountId) || 0) + t.amount
    );
    transferInByAccount.set(
      t.toAccountId,
      (transferInByAccount.get(t.toAccountId) || 0) + t.amount
    );
  }

  const totalIncome = [...incomeByAccount.values()].reduce((s, n) => s + n, 0);
  const totalSplitIncome = [...splitIncomeByAccount.values()].reduce((s, n) => s + n, 0);

  return {
    incomeByAccount,
    splitIncomeByAccount,
    transferInByAccount,
    transferOutByAccount,
    totalIncome,
    totalSplitIncome,
  };
}

/** Net income effect on account this period: income + transfer in − transfer out */
export function accountIncomeNet(
  accountId: string,
  incomeByAccount: Map<string, number>,
  transferInByAccount: Map<string, number>,
  transferOutByAccount: Map<string, number>
) {
  return (
    (incomeByAccount.get(accountId) || 0) +
    (transferInByAccount.get(accountId) || 0) -
    (transferOutByAccount.get(accountId) || 0)
  );
}

export async function computeAllocationInsights(companyId: string): Promise<AllocationInsights> {
  await ensureLedgersBackfilled(companyId);

  const period = format(new Date(), 'yyyy-MM');
  const accountBalances = await computeAccountBalances(companyId);
  const trackedPositions = await loadTrackedAllocationPositions(companyId, accountBalances);
  const balanceByAccountId = new Map(accountBalances.map((a) => [a.id, a]));
  const balanceMap = new Map(accountBalances.map((a) => [a.id, a.balance]));

  const pockets = await getPocketBalances(companyId, {
    period,
    accountBalances: balanceMap,
  });

  const now = new Date();
  const periodStart = startOfMonth(now);
  const periodEnd = endOfMonth(now);

  const {
    splitIncomeByAccount,
    transferInByAccount,
    transferOutByAccount,
    totalIncome,
    totalSplitIncome,
  } = await loadPeriodIncomeAndTransfers(companyId, periodStart, periodEnd);

  const allocations: AllocationRow[] = pockets.map((p) => {
    const incomeTarget = totalSplitIncome * ((p.percentage || 0) / 100);
    let incomeNet = 0;
    if (p.accountId) {
      const net = accountIncomeNet(
        p.accountId,
        splitIncomeByAccount,
        transferInByAccount,
        transferOutByAccount
      );
      // Weight by pocket % among siblings on same account (1:1 → full net)
      const siblings = pockets.filter((x) => x.accountId === p.accountId);
      const sibPct = siblings.reduce((s, x) => s + (x.percentage || 0), 0);
      if (siblings.length <= 1 || sibPct <= EPS) {
        incomeNet = net;
      } else {
        incomeNet = net * ((p.percentage || 0) / sibPct);
      }
    }
    const incomeSelisih = incomeNet - incomeTarget;

    return {
      id: p.id,
      name: p.name,
      color: p.color,
      percentage: p.percentage,
      sharePercent: p.sharePercent,
      pocketBalance: p.displayBalance,
      monthIn: p.monthIn,
      monthOut: p.monthOut,
      accountId: p.accountId,
      accountName: p.accountName,
      accountBalance: p.accountBalance,
      difference: p.difference,
      incomeTarget,
      incomeNet,
      incomeSelisih,
    };
  });

  const totalPocketBalance = allocations.reduce((s, a) => s + a.pocketBalance, 0);

  const byAccount = new Map<
    string,
    {
      accountId: string;
      accountName: string;
      accountColor: string | null;
      balance: number;
      targetFromIncome: number;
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
      targetFromIncome: 0,
      pocketTotal: 0,
      linkedAllocations: [],
    };
    existing.pocketTotal += alloc.pocketBalance;
    existing.targetFromIncome += alloc.incomeTarget;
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

  const recommendations = buildIncomeTransferRecommendations({
    positions: trackedPositions,
    accounts: accountBalances,
  });

  const pocketAdvanceRecommendations =
    await getPocketAdvanceRecommendations(companyId);
  const hasTips = recommendations.length > 0;
  const cleanedAllocations = hasTips
    ? allocations
    : allocations.map((a) => ({ ...a, incomeSelisih: 0 }));

  return {
    period,
    totalIncome,
    totalPocketBalance,
    allocations: cleanedAllocations,
    accountSummaries,
    recommendations,
    pocketAdvanceRecommendations,
    pockets,
  };
}
