"use client";

import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import Link from "next/link";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Percent,
  ArrowUpRight,
  ArrowDownRight,
  HandCoins,
} from "lucide-react";
import {
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { formatCurrency, getPercentageChange, formatDate } from "@/lib/utils";
import DashboardPeriodFilter, {
  buildDashboardPeriodQuery,
  loadStoredPeriod,
} from "@/components/DashboardPeriodFilter";
import type { DashboardPeriodInput } from "@/lib/dashboard-period";
import ProductTour from "@/components/ProductTour";
import DashboardCommandCenter from "@/components/DashboardCommandCenter";
import DashboardCompactBalances from "@/components/DashboardCompactBalances";
import DashboardPeriodSpotlight from "@/components/DashboardPeriodSpotlight";
import DashboardTrendPanel from "@/components/DashboardTrendPanel";
import { useSubscriptionCapabilities } from "@/components/SubscriptionCapabilitiesProvider";
import { fetchJson, financeQueryKeys } from "@/lib/web-query";
import "./dashboard-command-center.css";
import "./dashboard-period-insight.css";
import "./dashboard-trend-filter.css";

interface DashboardData {
  company: {
    id: string;
    name: string;
    displayName?: string;
    accountType?: string;
    address: string | null;
    phone: string | null;
    logo: string | null;
    avatar?: string | null;
  } | null;
  totalIncome: number;
  totalExpense: number;
  profit: number;
  profitMargin: number;
  prevIncome: number;
  prevExpense: number;
  prevProfit: number;
  expenseByCategory: { name: string; value: number; color: string }[];
  omzetAllocations: {
    id?: string;
    name: string;
    kind?: string;
    percentage: number;
    sharePercent?: number;
    amount: number;
    pocketBalance?: number;
    monthIn?: number;
    monthOut?: number;
    color: string;
    accountId?: string | null;
    accountName?: string | null;
    accountBalance?: number | null;
    difference?: number | null;
    incomeTarget?: number;
    incomeNet?: number;
    incomeSelisih?: number;
    allocationGroupId?: string | null;
    group?: {
      id: string;
      name: string;
      color: string | null;
      sortOrder: number;
    } | null;
  }[];
  totalAllocated: number;
  unallocated: number;
  accountBalances: {
    id: string;
    name: string;
    type: string;
    balance: number;
    color: string;
    accountGroupId?: string | null;
    group?: {
      id: string;
      name: string;
      color: string | null;
      sortOrder: number;
    } | null;
  }[];
  totalBalance: number;
  totalsMismatch?: boolean;
  allocationBalanceMismatch?: boolean;
  transferRecommendationCount?: number;
  showAllocationTransferAlert?: boolean;
  unlinkedAccountCount?: number;
  unallocatedIncomeCount?: number;
  unallocatedIncomeAmount?: number;
  recentTransactions: {
    id: string;
    date: string;
    description: string;
    amount: number;
    type: string;
    categoryName: string;
    categoryColor: string;
    accountName: string | null;
  }[];
  periodLabel?: string;
  comparePeriodLabel?: string;
  outstandingUtang?: number;
  outstandingPiutang?: number;
  canUseDebts?: boolean;
}

export default function DashboardPage() {
  const { loading: capabilitiesLoading, features } =
    useSubscriptionCapabilities();
  const { data: session } = useSession();
  const companyId =
    (session?.user as { companyId?: string | null } | undefined)?.companyId ||
    null;
  const [period, setPeriod] = useState<DashboardPeriodInput | null>(null);

  useEffect(() => {
    // Stored browser preferences are intentionally synchronized after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPeriod(loadStoredPeriod());
  }, []);

  useEffect(() => {
    if (
      !capabilitiesLoading &&
      !features.custom_dashboard_period &&
      period?.preset === "custom"
    ) {
      const fallback = { preset: "this_month" as const };
      // Reconcile a stored custom range after live plan capabilities finish loading.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPeriod(fallback);
      try {
        localStorage.setItem("dashboard-period", JSON.stringify(fallback));
      } catch {
        // Ignore browser storage restrictions.
      }
    }
  }, [capabilitiesLoading, features.custom_dashboard_period, period?.preset]);

  const dashboardQueryString = period ? buildDashboardPeriodQuery(period) : "";
  const dashboardQuery = useQuery({
    queryKey: financeQueryKeys.dashboard(
      companyId || "none",
      dashboardQueryString,
    ),
    enabled: Boolean(period && companyId),
    refetchInterval: 30_000,
    queryFn: async () => {
      const json = await fetchJson<DashboardData>(
        `/api/dashboard?${dashboardQueryString}`,
      );
      return {
        ...json,
        omzetAllocations: json.omzetAllocations || [],
        accountBalances: json.accountBalances || [],
        expenseByCategory: json.expenseByCategory || [],
        recentTransactions: json.recentTransactions || [],
        totalAllocated: json.totalAllocated || 0,
        unallocated: json.unallocated || 0,
        totalBalance: json.totalBalance || 0,
        totalsMismatch: json.totalsMismatch || false,
        allocationBalanceMismatch: json.allocationBalanceMismatch || false,
        transferRecommendationCount: json.transferRecommendationCount || 0,
        showAllocationTransferAlert: json.showAllocationTransferAlert || false,
        unlinkedAccountCount: json.unlinkedAccountCount || 0,
        unallocatedIncomeCount: json.unallocatedIncomeCount || 0,
        unallocatedIncomeAmount: json.unallocatedIncomeAmount || 0,
      };
    },
  });
  const data = dashboardQuery.data || null;
  const queryError = dashboardQuery.error as
    (Error & { status?: number }) | null;
  const error =
    queryError?.status === 401
      ? "Sesi login berakhir. Silakan masuk kembali."
      : queryError?.message || "";
  const fetchDashboard = () => {
    void dashboardQuery.refetch();
  };

  const handlePeriodChange = (next: DashboardPeriodInput) => {
    setPeriod(next);
  };

  if (!period || dashboardQuery.isPending) {
    return (
      <div className="dashboard-page dashboard-page-loading">
        <div className="page-header dashboard-page-header">
          <div>
            <div
              className="skeleton"
              style={{ width: "200px", height: "36px", marginBottom: "8px" }}
            ></div>
            <div
              className="skeleton"
              style={{ width: "150px", height: "20px" }}
            ></div>
          </div>
          {period && (
            <DashboardPeriodFilter
              value={period}
              onChange={handlePeriodChange}
            />
          )}
        </div>
        <div className="dashboard-profile-skeleton skeleton" />
        <div className="stats-grid dashboard-kpi-grid">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="glass-card stat-card skeleton"
              style={{ height: "140px" }}
            ></div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="dashboard-page">
        <div className="page-header dashboard-page-header">
          <div>
            <h1 className="page-title">Dashboard</h1>
            <p className="page-subtitle">Ringkasan keuangan</p>
          </div>
          {period && (
            <DashboardPeriodFilter
              value={period}
              onChange={handlePeriodChange}
            />
          )}
        </div>
        <div className="alert alert-danger">
          {error || "Data dashboard tidak tersedia."}
          <button
            className="btn btn-secondary btn-sm"
            style={{ marginLeft: "12px" }}
            onClick={fetchDashboard}
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  const incomeChange = getPercentageChange(data.totalIncome, data.prevIncome);
  const expenseChange = getPercentageChange(
    data.totalExpense,
    data.prevExpense,
  );
  const profitChange = getPercentageChange(data.profit, data.prevProfit);
  const compareLabel = data.comparePeriodLabel || "vs periode sebelumnya";
  const recentTransactionsForDash = data.recentTransactions.slice(0, 5);

  return (
    <div className="dashboard-page">
      <ProductTour phase="DASHBOARD" />
      <DashboardPeriodSpotlight
        period={period}
        periodLabel={data.periodLabel || "Periode ini"}
        company={data.company}
        onPeriodChange={handlePeriodChange}
      />

      <DashboardCommandCenter
        periodLabel={data.periodLabel || "Periode ini"}
        allocations={data.omzetAllocations}
        transferRecommendationCount={data.transferRecommendationCount || 0}
        unallocatedIncomeCount={data.unallocatedIncomeCount || 0}
        unallocatedIncomeAmount={data.unallocatedIncomeAmount || 0}
        unallocatedBalance={data.unallocated}
        unlinkedAccountCount={data.unlinkedAccountCount || 0}
        totalBalance={data.totalBalance}
        totalAllocated={data.totalAllocated}
        totalsMismatch={!!data.totalsMismatch}
        allocationBalanceMismatch={!!data.allocationBalanceMismatch}
        comparePeriodLabel={data.comparePeriodLabel}
        totalIncome={data.totalIncome}
        totalExpense={data.totalExpense}
        profit={data.profit}
        previousIncome={data.prevIncome}
        previousExpense={data.prevExpense}
        expenseByCategory={data.expenseByCategory}
      />

      <div className="stats-grid dashboard-kpi-grid" data-tour="dash-stats">
        <div className="glass-card stat-card emerald">
          <div className="dashboard-kpi-top">
            <div className="dashboard-kpi-copy">
              <div className="stat-card-label">Total Pemasukan</div>
              <div
                className="stat-card-value currency"
                style={{ color: "var(--emerald)" }}
              >
                {formatCurrency(data.totalIncome)}
              </div>
            </div>
            <div className="stat-card-icon emerald">
              <TrendingUp size={22} aria-hidden />
            </div>
          </div>
          <div
            className={`stat-card-change ${incomeChange >= 0 ? "positive" : "negative"}`}
          >
            {incomeChange >= 0 ? (
              <ArrowUpRight size={16} />
            ) : (
              <ArrowDownRight size={16} />
            )}
            {Math.abs(incomeChange).toFixed(1)}% {compareLabel}
          </div>
        </div>

        <div className="glass-card stat-card rose">
          <div className="dashboard-kpi-top">
            <div className="dashboard-kpi-copy">
              <div className="stat-card-label">Total Pengeluaran</div>
              <div
                className="stat-card-value currency"
                style={{ color: "var(--rose)" }}
              >
                {formatCurrency(data.totalExpense)}
              </div>
            </div>
            <div className="stat-card-icon rose">
              <TrendingDown size={22} aria-hidden />
            </div>
          </div>
          <div
            className={`stat-card-change ${expenseChange <= 0 ? "positive" : "negative"}`}
          >
            {expenseChange <= 0 ? (
              <ArrowDownRight size={16} />
            ) : (
              <ArrowUpRight size={16} />
            )}
            {Math.abs(expenseChange).toFixed(1)}% {compareLabel}
          </div>
        </div>

        <div className="glass-card stat-card blue">
          <div className="dashboard-kpi-top">
            <div className="dashboard-kpi-copy">
              <div className="stat-card-label">Selisih</div>
              <div
                className="stat-card-value currency"
                style={{ color: "var(--blue)" }}
              >
                {formatCurrency(data.profit)}
              </div>
            </div>
            <div className="stat-card-icon blue">
              <DollarSign size={22} aria-hidden />
            </div>
          </div>
          <div
            className={`stat-card-change ${profitChange >= 0 ? "positive" : "negative"}`}
          >
            {profitChange >= 0 ? (
              <ArrowUpRight size={16} />
            ) : (
              <ArrowDownRight size={16} />
            )}
            {Math.abs(profitChange).toFixed(1)}% {compareLabel}
          </div>
        </div>

        <div className="glass-card stat-card purple">
          <div className="dashboard-kpi-top">
            <div className="dashboard-kpi-copy">
              <div className="stat-card-label">Margin</div>
              <div
                className="stat-card-value currency"
                style={{ color: "var(--purple)" }}
              >
                {data.profitMargin.toFixed(1)}%
              </div>
            </div>
            <div className="stat-card-icon purple">
              <Percent size={22} aria-hidden />
            </div>
          </div>
          <div className="stat-card-change">Dari total pemasukan</div>
        </div>
      </div>

      {data.canUseDebts ? (
        <section className="dashboard-debt-card">
          <div className="dashboard-debt-metric is-debt">
            <div className="dashboard-debt-icon">
              <HandCoins size={18} aria-hidden />
            </div>
            <div>
              <span>Sisa utang</span>
              <strong className="currency">
                {formatCurrency(data.outstandingUtang || 0)}
              </strong>
            </div>
          </div>
          <div className="dashboard-debt-metric is-receivable">
            <div className="dashboard-debt-icon">
              <ArrowDownRight size={18} aria-hidden />
            </div>
            <div>
              <span>Sisa piutang</span>
              <strong className="currency">
                {formatCurrency(data.outstandingPiutang || 0)}
              </strong>
            </div>
          </div>
          <Link
            href="/debts"
            className="btn btn-secondary btn-sm dashboard-debt-action"
          >
            Kelola utang piutang
          </Link>
        </section>
      ) : (
        <section className="dashboard-debt-card is-upsell">
          <div className="dashboard-debt-upsell-copy">
            <div className="dashboard-debt-icon">
              <HandCoins size={18} aria-hidden />
            </div>
            <div>
              <strong>Utang &amp; Piutang</strong>
              <span>Fitur Pro — catat utang supplier & piutang pelanggan</span>
            </div>
          </div>
          <Link href="/billing" className="btn btn-primary btn-sm">
            Upgrade Pro
          </Link>
        </section>
      )}

      <DashboardCompactBalances
        accounts={data.accountBalances}
        pockets={data.omzetAllocations}
        totalBalance={data.totalBalance}
        totalAllocated={data.totalAllocated}
      />

      <div className="charts-grid dashboard-charts-grid">
        <DashboardTrendPanel companyId={companyId} />

        <div className="glass-card chart-card dashboard-panel dashboard-chart-panel">
          <h3 className="chart-card-title">Distribusi Pengeluaran</h3>
          <div className="dashboard-chart-canvas dashboard-chart-canvas--pie">
            {data.expenseByCategory.length > 0 ? (
              <div className="dashboard-chart-plot">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.expenseByCategory}
                      cx="50%"
                      cy="50%"
                      innerRadius="42%"
                      outerRadius="72%"
                      paddingAngle={2}
                      dataKey="value"
                      stroke="none"
                    >
                      {data.expenseByCategory.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(value) => formatCurrency(Number(value ?? 0))}
                      contentStyle={{
                        background: "var(--bg-tertiary)",
                        border: "1px solid var(--border)",
                        borderRadius: "8px",
                      }}
                      itemStyle={{ color: "var(--text-primary)" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="empty-state dashboard-chart-empty">
                <p>Belum ada data pengeluaran pada periode ini</p>
              </div>
            )}
            {data.expenseByCategory.length > 0 && (
              <div className="dashboard-chart-legend">
                {data.expenseByCategory.map((cat, i) => (
                  <div key={i} className="dashboard-chart-legend-item">
                    <span
                      className="dashboard-chart-legend-dot"
                      style={{ background: cat.color }}
                    />
                    <span>{cat.name}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="glass-card chart-card dashboard-panel dashboard-transactions-panel">
        <div className="dashboard-panel-header">
          <h3 className="chart-card-title" style={{ margin: 0 }}>
            Transaksi Terakhir
          </h3>
          <Link href="/transactions" className="dashboard-panel-link">
            Lihat semua
          </Link>
        </div>

        <div className="table-container dashboard-transactions-table">
          {recentTransactionsForDash.length > 0 ? (
            <table className="data-table">
              <tbody>
                {recentTransactionsForDash.map((tx) => (
                  <tr key={tx.id}>
                    <td
                      style={{
                        width: "100px",
                        fontSize: "0.8125rem",
                        color: "var(--text-secondary)",
                      }}
                    >
                      {formatDate(tx.date)}
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{tx.description}</div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          marginTop: "4px",
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          className="badge"
                          style={{
                            background: `${tx.categoryColor}20`,
                            color: tx.categoryColor,
                            fontSize: "0.6875rem",
                          }}
                        >
                          {tx.categoryName}
                        </span>
                        {tx.accountName && (
                          <span
                            className="badge"
                            style={{
                              background: "var(--bg-secondary)",
                              color: "var(--text-secondary)",
                              fontSize: "0.6875rem",
                            }}
                          >
                            {tx.accountName}
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      style={{
                        textAlign: "right",
                        fontWeight: 600,
                        color:
                          tx.type === "INCOME"
                            ? "var(--emerald)"
                            : "var(--rose)",
                      }}
                      className="currency"
                    >
                      {tx.type === "INCOME" ? "+" : "-"}
                      {formatCurrency(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty-state" style={{ padding: "60px 0" }}>
              <p>Belum ada transaksi.</p>
            </div>
          )}
        </div>
        {recentTransactionsForDash.length > 0 && (
          <div className="dashboard-transactions-mobile">
            {recentTransactionsForDash.map((tx) => (
              <article key={tx.id} className="dashboard-transaction-item">
                <div
                  className="dashboard-transaction-icon"
                  style={{
                    color: tx.categoryColor,
                    background: `${tx.categoryColor}18`,
                  }}
                >
                  {tx.type === "INCOME" ? (
                    <ArrowDownRight size={17} aria-hidden />
                  ) : (
                    <ArrowUpRight size={17} aria-hidden />
                  )}
                </div>
                <div className="dashboard-transaction-copy">
                  <strong>{tx.description}</strong>
                  <span>
                    {formatDate(tx.date)} · {tx.categoryName}
                    {tx.accountName ? ` · ${tx.accountName}` : ""}
                  </span>
                </div>
                <strong
                  className={`currency dashboard-transaction-amount ${tx.type === "INCOME" ? "is-income" : "is-expense"}`}
                >
                  {tx.type === "INCOME" ? "+" : "-"}
                  {formatCurrency(tx.amount)}
                </strong>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
