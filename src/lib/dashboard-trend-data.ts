import "server-only";

import {
  eachDayOfInterval,
  eachMonthOfInterval,
  endOfDay,
  endOfMonth,
  format,
  startOfDay,
  startOfMonth,
} from "date-fns";
import { prisma } from "@/lib/prisma";
import {
  type DashboardTrendMode,
  type DashboardTrendPreset,
  resolveDashboardTrend,
} from "@/lib/dashboard-trend";
import {
  getDebtTransactionIds,
  whereOperatingTransactionStrict,
} from "@/lib/transactions/filters";

export type DashboardTrendPoint = {
  month: string;
  income: number;
  expense: number;
  profit: number;
};

export type DashboardTrendData = {
  preset: DashboardTrendPreset;
  title: string;
  points: DashboardTrendPoint[];
};

type TrendBucket = {
  key: string;
  label: string;
  start: Date;
  end: Date;
};

function buildTrendBuckets(
  start: Date,
  end: Date,
  mode: DashboardTrendMode,
): TrendBucket[] {
  const dates =
    mode === "daily"
      ? eachDayOfInterval({ start, end })
      : eachMonthOfInterval({
          start: startOfMonth(start),
          end: startOfMonth(end),
        });

  return dates.map((date) => {
    const bucketStart =
      mode === "daily" ? startOfDay(date) : startOfMonth(date);
    const bucketEnd = mode === "daily" ? endOfDay(date) : endOfMonth(date);

    return {
      key: format(date, mode === "daily" ? "yyyy-MM-dd" : "yyyy-MM"),
      label: format(date, mode === "daily" ? "d MMM" : "MMM yy"),
      start: bucketStart < start ? start : bucketStart,
      end: bucketEnd > end ? end : bucketEnd,
    };
  });
}

export async function getCompanyDashboardTrend(
  companyId: string,
  preset?: DashboardTrendPreset,
): Promise<DashboardTrendData> {
  const trend = resolveDashboardTrend(preset);
  const debtTransactionIds = await getDebtTransactionIds(companyId);
  const buckets = buildTrendBuckets(trend.start, trend.end, trend.mode);
  const totalsByBucket = new Map(
    buckets.map((bucket) => [bucket.key, { income: 0, expense: 0 }]),
  );
  const transactions = await prisma.transaction.findMany({
    where: whereOperatingTransactionStrict(
      {
        companyId,
        type: { in: ["INCOME", "EXPENSE"] },
        date: { gte: trend.start, lte: trend.end },
      },
      debtTransactionIds,
    ),
    select: { type: true, amount: true, date: true },
  });

  for (const transaction of transactions) {
    const bucketKey = format(
      transaction.date,
      trend.mode === "daily" ? "yyyy-MM-dd" : "yyyy-MM",
    );
    const bucket = totalsByBucket.get(bucketKey);
    if (!bucket) continue;

    if (transaction.type === "INCOME") bucket.income += transaction.amount;
    else bucket.expense += transaction.amount;
  }

  const points = buckets.map((bucket) => {
    const totals = totalsByBucket.get(bucket.key)!;
    return {
      month: bucket.label,
      income: totals.income,
      expense: totals.expense,
      profit: totals.income - totals.expense,
    };
  });

  return {
    preset: trend.preset,
    title: trend.title,
    points,
  };
}
