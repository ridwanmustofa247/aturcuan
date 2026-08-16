import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CircleCheckBig,
  Sparkles,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";

type InsightCategory = {
  name: string;
  value: number;
  color?: string | null;
};

type DashboardPeriodInsightCardProps = {
  periodLabel: string;
  comparePeriodLabel?: string;
  totalIncome: number;
  totalExpense: number;
  profit: number;
  previousIncome: number;
  previousExpense: number;
  expenseByCategory: InsightCategory[];
};

type InsightTone = "emerald" | "amber" | "blue" | "rose";

type InsightSignal = {
  label: string;
  value: string;
  tone: InsightTone;
  color?: string | null;
};

type PeriodInsight = {
  title: string;
  description: string;
  status: string;
  tone: InsightTone;
  actionLabel: string;
  actionHref: string;
  signals: InsightSignal[];
};

function percentageChange(current: number, previous: number) {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function formatPercentage(value: number) {
  return `${new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
  }).format(Math.abs(value))}%`;
}

function formatSignedCurrency(value: number) {
  if (value === 0) return formatCurrency(0);
  return `${value > 0 ? "+" : "−"}${formatCurrency(Math.abs(value))}`;
}

function normalizedCompareLabel(label?: string) {
  const normalized = label?.replace(/^vs\s+/i, "").trim();
  return normalized || "periode sebelumnya";
}

function buildInsight({
  periodLabel,
  comparePeriodLabel,
  totalIncome,
  totalExpense,
  profit,
  previousIncome,
  previousExpense,
  expenseByCategory,
}: DashboardPeriodInsightCardProps): PeriodInsight {
  const periodName = periodLabel.toLowerCase();
  const comparison = normalizedCompareLabel(comparePeriodLabel);
  const largestExpense = expenseByCategory[0];
  const largestShare =
    largestExpense && totalExpense > 0
      ? (largestExpense.value / totalExpense) * 100
      : 0;
  const expenseChange = percentageChange(totalExpense, previousExpense);
  const incomeChange = percentageChange(totalIncome, previousIncome);
  const hasActivity = totalIncome > 0 || totalExpense > 0;

  if (!hasActivity) {
    return {
      title: `Belum ada transaksi ${periodName}`,
      description:
        "Catat pemasukan atau pengeluaran agar pola keuangan mulai terbaca di sini.",
      status: "Mulai pantau",
      tone: "blue",
      actionLabel: "Tambah pemasukan",
      actionHref: "/transactions?type=income&action=new",
      signals: [
        { label: "Pemasukan", value: "Belum ada", tone: "blue" },
        { label: "Pengeluaran", value: "Belum ada", tone: "blue" },
      ],
    };
  }

  const signals: InsightSignal[] = [
    {
      label: "Selisih periode",
      value: formatSignedCurrency(profit),
      tone: profit > 0 ? "emerald" : profit < 0 ? "rose" : "blue",
    },
  ];

  if (largestExpense) {
    signals.push({
      label: "Biaya terbesar",
      value: `${largestExpense.name} · ${formatPercentage(largestShare)}`,
      tone: "amber",
      color: largestExpense.color,
    });
  } else if (totalIncome > 0) {
    signals.push({
      label: "Pemasukan tercatat",
      value: formatCurrency(totalIncome),
      tone: "emerald",
    });
  }

  if (expenseChange !== null) {
    signals.push({
      label: `vs ${comparison}`,
      value:
        expenseChange === 0
          ? "Tetap"
          : `${expenseChange > 0 ? "Naik" : "Turun"} ${formatPercentage(expenseChange)}`,
      tone: expenseChange > 0 ? "rose" : expenseChange < 0 ? "emerald" : "blue",
    });
  } else if (incomeChange !== null) {
    signals.push({
      label: `vs ${comparison}`,
      value:
        incomeChange === 0
          ? "Tetap"
          : `${incomeChange > 0 ? "Naik" : "Turun"} ${formatPercentage(incomeChange)}`,
      tone: incomeChange > 0 ? "emerald" : "rose",
    });
  }

  if (profit < 0) {
    return {
      title: `Pengeluaran lebih besar ${formatCurrency(Math.abs(profit))}`,
      description: `Pengeluaran ${periodName} melebihi pemasukan. Lihat transaksi yang paling banyak menyerap dana.`,
      status: "Perlu dipantau",
      tone: "rose",
      actionLabel: "Lihat pengeluaran",
      actionHref: "/transactions?type=expense",
      signals,
    };
  }

  if (expenseChange !== null && expenseChange >= 5) {
    return {
      title: `Pengeluaran naik ${formatPercentage(expenseChange)} dibanding ${comparison}`,
      description: `Ada tambahan ${formatCurrency(totalExpense - previousExpense)} pada pengeluaran ${periodName}.`,
      status: "Perlu dipantau",
      tone: "amber",
      actionLabel: "Lihat pengeluaran",
      actionHref: "/transactions?type=expense",
      signals,
    };
  }

  if (largestExpense && largestShare >= 35) {
    return {
      title: `${largestExpense.name} menyerap ${formatPercentage(largestShare)} pengeluaran`,
      description: `${formatCurrency(largestExpense.value)} berasal dari kategori ini pada ${periodName}.`,
      status: "Pola utama",
      tone: "amber",
      actionLabel: "Lihat pengeluaran",
      actionHref: "/transactions?type=expense",
      signals,
    };
  }

  if (incomeChange !== null && incomeChange >= 5) {
    return {
      title: `Pemasukan naik ${formatPercentage(incomeChange)} dibanding ${comparison}`,
      description: `Pemasukan ${periodName} bertambah ${formatCurrency(totalIncome - previousIncome)}.`,
      status: "Tren positif",
      tone: "emerald",
      actionLabel: "Lihat pemasukan",
      actionHref: "/transactions?type=income",
      signals,
    };
  }

  if (profit > 0) {
    return {
      title: "Arus usaha masih positif",
      description: `Pemasukan ${periodName} menutup pengeluaran dengan selisih ${formatCurrency(profit)}.`,
      status: "Terkendali",
      tone: "emerald",
      actionLabel: "Lihat transaksi",
      actionHref: "/transactions",
      signals,
    };
  }

  return {
    title: "Pemasukan dan pengeluaran seimbang",
    description: `Belum ada selisih bersih pada ${periodName}.`,
    status: "Seimbang",
    tone: "blue",
    actionLabel: "Lihat transaksi",
    actionHref: "/transactions",
    signals,
  };
}

export default function DashboardPeriodInsightCard(
  props: DashboardPeriodInsightCardProps,
) {
  const insight = buildInsight(props);
  const StatusIcon =
    insight.tone === "emerald"
      ? CircleCheckBig
      : insight.tone === "rose"
        ? ArrowDownRight
        : ArrowUpRight;

  return (
    <article
      className={`dashboard-command-card dashboard-insight-card is-${insight.tone}`}
      aria-label={`Sorotan keuangan ${props.periodLabel}`}
    >
      <div className="dashboard-insight-header">
        <div>
          <span className="dashboard-insight-eyebrow">
            <Sparkles size={14} aria-hidden />
            Sorotan periode
          </span>
          <h2>{insight.title}</h2>
          <p>{insight.description}</p>
        </div>
        <span className="dashboard-insight-status">
          <StatusIcon size={14} aria-hidden />
          {insight.status}
        </span>
      </div>

      <div className="dashboard-insight-signals" aria-label="Rincian sorotan">
        {insight.signals.map((signal) => (
          <div
            className={`dashboard-insight-signal is-${signal.tone}`}
            key={`${signal.label}-${signal.value}`}
          >
            <span
              className="dashboard-insight-signal-dot"
              style={signal.color ? { backgroundColor: signal.color } : undefined}
              aria-hidden
            />
            <span>
              <small>{signal.label}</small>
              <strong className="currency">{signal.value}</strong>
            </span>
          </div>
        ))}
      </div>

      <Link href={insight.actionHref} className="dashboard-insight-action">
        {insight.actionLabel}
        <ArrowRight size={15} aria-hidden />
      </Link>
    </article>
  );
}
