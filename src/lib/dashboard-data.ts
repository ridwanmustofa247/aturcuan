import { prisma } from "@/lib/prisma";
import { endOfMonth, format, startOfMonth } from "date-fns";
import { computeAccountBalances } from "@/lib/accounts";
import {
  ensureLedgersBackfilled,
  getPocketBalances,
} from "@/lib/allocation-pockets";
import {
  accountIncomeNet,
  computeAllocationInsights,
  loadPeriodIncomeAndTransfers,
} from "@/lib/allocation-insights";
import {
  type DashboardPeriodInput,
  getCustomMonthlyTrendMonths,
  getDailyTrendDays,
  getMonthlyTrendMonths,
  resolveDashboardPeriod,
} from "@/lib/dashboard-period";
import { getCompanyDebtSummaries } from "@/lib/debts";
import {
  whereOperatingTransactionStrict,
  getDebtTransactionIds,
} from "@/lib/transactions/filters";
import { canUseConfiguredFeature } from "@/lib/subscription/plan-entitlements";
import { getEffectivePlanForCompany } from "@/lib/subscription/service";

async function aggregateByType(
  companyId: string,
  type: "INCOME" | "EXPENSE",
  start: Date,
  end: Date,
  debtTransactionIds: string[],
) {
  const result = await prisma.transaction.aggregate({
    _sum: { amount: true },
    where: whereOperatingTransactionStrict(
      {
        companyId,
        type,
        date: { gte: start, lte: end },
      },
      debtTransactionIds,
    ),
  });
  return result._sum.amount || 0;
}

export async function getCompanyDashboardData(
  companyId: string,
  periodInput?: Partial<DashboardPeriodInput>,
  options: { includeTrend?: boolean } = {},
) {
  const period = resolveDashboardPeriod(periodInput);
  const includeTrend = options.includeTrend !== false;
  const debtTransactionIds = await getDebtTransactionIds(companyId);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      id: true,
      name: true,
      accountType: true,
      address: true,
      phone: true,
      logo: true,
    },
  });

  const ownerMember = company
    ? await prisma.member.findFirst({
        where: { companyId, role: "OWNER" },
        include: { user: { select: { name: true, avatar: true } } },
      })
    : null;

  const isIndividual = company?.accountType === "INDIVIDUAL";

  const totalIncome = await aggregateByType(
    companyId,
    "INCOME",
    period.start,
    period.end,
    debtTransactionIds,
  );
  const totalExpense = await aggregateByType(
    companyId,
    "EXPENSE",
    period.start,
    period.end,
    debtTransactionIds,
  );
  const profit = totalIncome - totalExpense;
  const profitMargin = totalIncome > 0 ? (profit / totalIncome) * 100 : 0;

  const prevIncome = await aggregateByType(
    companyId,
    "INCOME",
    period.compareStart,
    period.compareEnd,
    debtTransactionIds,
  );
  const prevExpense = await aggregateByType(
    companyId,
    "EXPENSE",
    period.compareStart,
    period.compareEnd,
    debtTransactionIds,
  );
  const prevProfit = prevIncome - prevExpense;

  const monthlyTrend: {
    month: string;
    income: number;
    expense: number;
    profit: number;
  }[] = [];

  if (includeTrend && period.trendMode === "daily") {
    const days = getDailyTrendDays(period);
    for (const day of days) {
      const dayStart = day;
      const dayEnd = new Date(day);
      dayEnd.setHours(23, 59, 59, 999);
      const inc = await aggregateByType(
        companyId,
        "INCOME",
        dayStart,
        dayEnd,
        debtTransactionIds,
      );
      const exp = await aggregateByType(
        companyId,
        "EXPENSE",
        dayStart,
        dayEnd,
        debtTransactionIds,
      );
      monthlyTrend.push({
        month: format(day, "d MMM"),
        income: inc,
        expense: exp,
        profit: inc - exp,
      });
    }
  } else if (includeTrend && period.preset === "custom") {
    const months = getCustomMonthlyTrendMonths(period);
    for (const monthDate of months) {
      const mStart = startOfMonth(monthDate);
      const mEnd = endOfMonth(monthDate);
      const rangeStart = mStart < period.start ? period.start : mStart;
      const rangeEnd = mEnd > period.end ? period.end : mEnd;
      const inc = await aggregateByType(
        companyId,
        "INCOME",
        rangeStart,
        rangeEnd,
        debtTransactionIds,
      );
      const exp = await aggregateByType(
        companyId,
        "EXPENSE",
        rangeStart,
        rangeEnd,
        debtTransactionIds,
      );
      monthlyTrend.push({
        month: format(monthDate, "MMM yy"),
        income: inc,
        expense: exp,
        profit: inc - exp,
      });
    }
  } else if (includeTrend) {
    const months = getMonthlyTrendMonths(period);
    for (const monthDate of months) {
      const mStart = startOfMonth(monthDate);
      const mEnd = endOfMonth(monthDate);
      const inc = await aggregateByType(
        companyId,
        "INCOME",
        mStart,
        mEnd,
        debtTransactionIds,
      );
      const exp = await aggregateByType(
        companyId,
        "EXPENSE",
        mStart,
        mEnd,
        debtTransactionIds,
      );
      monthlyTrend.push({
        month: format(monthDate, "MMM yy"),
        income: inc,
        expense: exp,
        profit: inc - exp,
      });
    }
  }

  const expenseTransactions = await prisma.transaction.findMany({
    where: whereOperatingTransactionStrict(
      {
        companyId,
        type: "EXPENSE",
        date: { gte: period.start, lte: period.end },
      },
      debtTransactionIds,
    ),
    include: { category: true },
  });

  const expenseMap = new Map<
    string,
    { name: string; value: number; color: string | null }
  >();
  expenseTransactions.forEach((tx) => {
    const current = expenseMap.get(tx.categoryId) || {
      name: tx.category.name,
      value: 0,
      color: tx.category.color,
    };
    current.value += tx.amount;
    expenseMap.set(tx.categoryId, current);
  });
  const expenseByCategory = Array.from(expenseMap.values()).sort(
    (a, b) => b.value - a.value,
  );

  let accountBalances: Awaited<ReturnType<typeof computeAccountBalances>> = [];
  try {
    accountBalances = await computeAccountBalances(companyId);
  } catch (accountError) {
    console.error("Account balances query failed:", accountError);
    accountBalances = [];
  }
  const balanceByAccountId = new Map(
    accountBalances.map((a) => [a.id, a.balance]),
  );
  const totalBalance = accountBalances.reduce((sum, a) => sum + a.balance, 0);

  await ensureLedgersBackfilled(companyId);
  const pockets = await getPocketBalances(companyId, {
    period: period.budgetPeriod,
    accountBalances: balanceByAccountId,
    flowRange: { start: period.start, end: period.end },
  });

  const {
    splitIncomeByAccount,
    transferInByAccount,
    transferOutByAccount,
    totalSplitIncome,
  } = await loadPeriodIncomeAndTransfers(companyId, period.start, period.end);

  const omzetAllocations = pockets.map((p) => {
    const incomeTarget = totalSplitIncome * ((p.percentage || 0) / 100);
    let incomeNet = 0;
    if (p.accountId) {
      const net = accountIncomeNet(
        p.accountId,
        splitIncomeByAccount,
        transferInByAccount,
        transferOutByAccount,
      );
      const siblings = pockets.filter((x) => x.accountId === p.accountId);
      const sibPct = siblings.reduce((s, x) => s + (x.percentage || 0), 0);
      if (siblings.length <= 1 || sibPct <= 1) {
        incomeNet = net;
      } else {
        incomeNet = net * ((p.percentage || 0) / sibPct);
      }
    }
    const incomeSelisih = incomeNet - incomeTarget;

    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      percentage: p.percentage,
      sharePercent: p.sharePercent,
      amount: p.displayBalance,
      pocketBalance: p.displayBalance,
      monthIn: p.monthIn,
      monthOut: p.monthOut,
      color: p.color,
      accountId: p.accountId,
      accountName: p.accountName,
      accountBalance: p.accountBalance,
      difference: p.difference,
      incomeTarget,
      incomeNet,
      incomeSelisih,
      allocationGroupId: p.allocationGroupId,
      group: p.group,
    };
  });

  const totalAllocated = omzetAllocations.reduce(
    (sum, a) => sum + a.pocketBalance,
    0,
  );
  const linkedAccountIds = new Set(
    omzetAllocations.map((a) => a.accountId).filter((id): id is string => !!id),
  );
  const unlinkedAccounts = accountBalances.filter(
    (a) => !linkedAccountIds.has(a.id),
  );
  const unlinkedAccountCount = unlinkedAccounts.length;
  const unallocated = unlinkedAccounts.reduce((sum, a) => sum + a.balance, 0);

  const allocationBalanceMismatch = (() => {
    const pocketSumByAccount = new Map<string, number>();
    for (const alloc of omzetAllocations) {
      if (!alloc.accountId) continue;
      pocketSumByAccount.set(
        alloc.accountId,
        (pocketSumByAccount.get(alloc.accountId) || 0) + alloc.pocketBalance,
      );
    }

    for (const acc of accountBalances) {
      if (!linkedAccountIds.has(acc.id)) continue;
      const pocketSum = pocketSumByAccount.get(acc.id) || 0;
      if (Math.abs(acc.balance - pocketSum) >= 1) {
        return true;
      }
    }
    return false;
  })();

  const totalsMismatch = Math.abs(totalBalance - totalAllocated) >= 1;

  let transferRecommendationCount = 0;
  try {
    const insights = await computeAllocationInsights(companyId);
    transferRecommendationCount =
      insights.recommendations.length +
      insights.pocketAdvanceRecommendations.length;
  } catch (insightsError) {
    console.error("Transfer insights query failed:", insightsError);
  }

  // Jangan tampilkan selisih kuning kalau tidak ada saran transfer actionable
  if (transferRecommendationCount === 0) {
    for (const alloc of omzetAllocations) {
      alloc.incomeSelisih = 0;
    }
  }

  const showAllocationTransferAlert =
    transferRecommendationCount > 0 ||
    allocationBalanceMismatch ||
    (totalsMismatch && Math.abs(unallocated) < 1);

  // Keep this all-time: an older income left outside the allocation plan is
  // still actionable even when the dashboard period changes.
  const unallocatedIncomeSummary = await prisma.transaction.aggregate({
    _count: { _all: true },
    _sum: { amount: true },
    where: whereOperatingTransactionStrict(
      {
        companyId,
        type: "INCOME",
        incomeAllocationPlan: { is: { mode: "NONE" } },
      },
      debtTransactionIds,
    ),
  });
  const unallocatedIncomeCount = unallocatedIncomeSummary._count._all;
  const unallocatedIncomeAmount = unallocatedIncomeSummary._sum.amount || 0;

  const recentTxs = await prisma.transaction.findMany({
    where: whereOperatingTransactionStrict(
      {
        companyId,
        date: { gte: period.start, lte: period.end },
      },
      debtTransactionIds,
    ),
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 8,
    include: { category: true, account: true },
  });

  const recentTransactions = recentTxs.map((tx) => ({
    id: tx.id,
    date: tx.date.toISOString(),
    description: tx.description,
    amount: tx.amount,
    type: tx.type,
    categoryName: tx.category.name,
    categoryColor: tx.category.color,
    accountName: tx.account?.name || null,
  }));

  const transactionCount = await prisma.transaction.count({
    where: { companyId },
  });
  const plan = await getEffectivePlanForCompany(companyId);
  const canUseDebts = await canUseConfiguredFeature(plan, "debts");
  const debtSummary = canUseDebts
    ? await getCompanyDebtSummaries(companyId)
    : {
        outstandingUtang: 0,
        outstandingPiutang: 0,
        dueSoonCount: 0,
        openCount: 0,
      };

  return {
    company: company
      ? {
          id: company.id,
          name: company.name,
          displayName: isIndividual
            ? ownerMember?.user.name || company.name
            : company.name,
          accountType: company.accountType,
          address: company.address,
          phone: company.phone,
          logo: company.logo ?? null,
          avatar: isIndividual ? (ownerMember?.user.avatar ?? null) : null,
        }
      : null,
    totalIncome,
    totalExpense,
    profit,
    profitMargin,
    prevIncome,
    prevExpense,
    prevProfit,
    monthlyTrend,
    expenseByCategory,
    omzetAllocations,
    totalAllocated,
    unallocated,
    unlinkedAccountCount,
    accountBalances,
    totalBalance,
    totalsMismatch,
    allocationBalanceMismatch,
    transferRecommendationCount,
    showAllocationTransferAlert,
    unallocatedIncomeCount,
    unallocatedIncomeAmount,
    recentTransactions,
    transactionCount,
    canUseDebts,
    outstandingUtang: debtSummary.outstandingUtang,
    outstandingPiutang: debtSummary.outstandingPiutang,
    periodLabel: period.label,
    comparePeriodLabel: period.compareLabel,
    trendTitle: period.trendTitle,
    periodPreset: period.preset,
  };
}
