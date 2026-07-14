import { prisma } from '@/lib/prisma';
import { endOfMonth, format, startOfMonth } from 'date-fns';
import { computeAccountBalances } from '@/lib/accounts';
import { ensureLedgersBackfilled, getPocketBalances } from '@/lib/allocation-pockets';
import {
  type DashboardPeriodInput,
  getCustomMonthlyTrendMonths,
  getDailyTrendDays,
  getMonthlyTrendMonths,
  resolveDashboardPeriod,
} from '@/lib/dashboard-period';
import { getCompanyDebtSummaries } from '@/lib/debts';
import { canUseFeature } from '@/lib/subscription/plans';
import { getEffectivePlanForCompany } from '@/lib/subscription/service';

async function aggregateByType(
  companyId: string,
  type: 'INCOME' | 'EXPENSE',
  start: Date,
  end: Date
) {
  const result = await prisma.transaction.aggregate({
    _sum: { amount: true },
    where: { companyId, type, date: { gte: start, lte: end } },
  });
  return result._sum.amount || 0;
}

export async function getCompanyDashboardData(
  companyId: string,
  periodInput?: Partial<DashboardPeriodInput>
) {
  const period = resolveDashboardPeriod(periodInput);

  const company = await prisma.company.findUnique({
    where: { id: companyId },
  });

  const ownerMember = company
    ? await prisma.member.findFirst({
        where: { companyId, role: 'OWNER' },
        include: { user: { select: { name: true, avatar: true } } },
      })
    : null;

  const isIndividual = company?.accountType === 'INDIVIDUAL';

  const totalIncome = await aggregateByType(companyId, 'INCOME', period.start, period.end);
  const totalExpense = await aggregateByType(companyId, 'EXPENSE', period.start, period.end);
  const profit = totalIncome - totalExpense;
  const profitMargin = totalIncome > 0 ? (profit / totalIncome) * 100 : 0;

  const prevIncome = await aggregateByType(companyId, 'INCOME', period.compareStart, period.compareEnd);
  const prevExpense = await aggregateByType(companyId, 'EXPENSE', period.compareStart, period.compareEnd);
  const prevProfit = prevIncome - prevExpense;

  const monthlyTrend: { month: string; income: number; expense: number; profit: number }[] = [];

  if (period.trendMode === 'daily') {
    const days = getDailyTrendDays(period);
    for (const day of days) {
      const dayStart = day;
      const dayEnd = new Date(day);
      dayEnd.setHours(23, 59, 59, 999);
      const inc = await aggregateByType(companyId, 'INCOME', dayStart, dayEnd);
      const exp = await aggregateByType(companyId, 'EXPENSE', dayStart, dayEnd);
      monthlyTrend.push({
        month: format(day, 'd MMM'),
        income: inc,
        expense: exp,
        profit: inc - exp,
      });
    }
  } else if (period.preset === 'custom') {
    const months = getCustomMonthlyTrendMonths(period);
    for (const monthDate of months) {
      const mStart = startOfMonth(monthDate);
      const mEnd = endOfMonth(monthDate);
      const rangeStart = mStart < period.start ? period.start : mStart;
      const rangeEnd = mEnd > period.end ? period.end : mEnd;
      const inc = await aggregateByType(companyId, 'INCOME', rangeStart, rangeEnd);
      const exp = await aggregateByType(companyId, 'EXPENSE', rangeStart, rangeEnd);
      monthlyTrend.push({
        month: format(monthDate, 'MMM yy'),
        income: inc,
        expense: exp,
        profit: inc - exp,
      });
    }
  } else {
    const months = getMonthlyTrendMonths(period);
    for (const monthDate of months) {
      const mStart = startOfMonth(monthDate);
      const mEnd = endOfMonth(monthDate);
      const inc = await aggregateByType(companyId, 'INCOME', mStart, mEnd);
      const exp = await aggregateByType(companyId, 'EXPENSE', mStart, mEnd);
      monthlyTrend.push({
        month: format(monthDate, 'MMM yy'),
        income: inc,
        expense: exp,
        profit: inc - exp,
      });
    }
  }

  const expenseTransactions = await prisma.transaction.findMany({
    where: {
      companyId,
      type: 'EXPENSE',
      date: { gte: period.start, lte: period.end },
    },
    include: { category: true },
  });

  const expenseMap = new Map<string, { name: string; value: number; color: string | null }>();
  expenseTransactions.forEach((tx) => {
    const current = expenseMap.get(tx.categoryId) || {
      name: tx.category.name,
      value: 0,
      color: tx.category.color,
    };
    current.value += tx.amount;
    expenseMap.set(tx.categoryId, current);
  });
  const expenseByCategory = Array.from(expenseMap.values()).sort((a, b) => b.value - a.value);

  let accountBalances: Awaited<ReturnType<typeof computeAccountBalances>> = [];
  try {
    accountBalances = await computeAccountBalances(companyId);
  } catch (accountError) {
    console.error('Account balances query failed:', accountError);
    accountBalances = [];
  }
  const balanceByAccountId = new Map(accountBalances.map((a) => [a.id, a.balance]));
  const totalBalance = accountBalances.reduce((sum, a) => sum + a.balance, 0);

  await ensureLedgersBackfilled(companyId);
  const pockets = await getPocketBalances(companyId, {
    period: period.budgetPeriod,
    accountBalances: balanceByAccountId,
    flowRange: { start: period.start, end: period.end },
  });

  const omzetAllocations = pockets.map((p) => ({
    id: p.id,
    name: p.name,
    percentage: p.percentage,
    amount: p.balance,
    pocketBalance: p.balance,
    monthIn: p.monthIn,
    monthOut: p.monthOut,
    color: p.color,
    accountId: p.accountId,
    accountName: p.accountName,
    accountBalance: p.accountBalance,
    difference: p.difference,
    expenseCategories: p.expenseCategories,
  }));

  const totalAllocated = omzetAllocations.reduce((sum, a) => sum + a.pocketBalance, 0);
  const unallocated = Math.max(0, totalBalance - totalAllocated);

  const recentTxs = await prisma.transaction.findMany({
    where: {
      companyId,
      date: { gte: period.start, lte: period.end },
    },
    orderBy: { date: 'desc' },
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

  const transactionCount = await prisma.transaction.count({ where: { companyId } });
  const plan = await getEffectivePlanForCompany(companyId);
  const canUseDebts = canUseFeature(plan, 'debts');
  const debtSummary = canUseDebts
    ? await getCompanyDebtSummaries(companyId)
    : { outstandingUtang: 0, outstandingPiutang: 0, dueSoonCount: 0, openCount: 0 };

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
          avatar: isIndividual ? ownerMember?.user.avatar ?? null : null,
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
    accountBalances,
    totalBalance,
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
