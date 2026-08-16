"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import DashboardTrendFilter from "@/components/DashboardTrendFilter";
import {
  DEFAULT_DASHBOARD_TREND_PRESET,
  type DashboardTrendPreset,
} from "@/lib/dashboard-trend";
import { fetchJson } from "@/lib/web-query";
import { formatCurrency } from "@/lib/utils";

type DashboardTrendResponse = {
  preset: DashboardTrendPreset;
  title: string;
  points: {
    month: string;
    income: number;
    expense: number;
    profit: number;
  }[];
};

type DashboardTrendPanelProps = {
  companyId?: string | null;
};

function DashboardTrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number; color: string }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="dashboard-chart-tooltip">
      <p>{label}</p>
      {payload.map((item) => (
        <span key={item.name} style={{ color: item.color }}>
          {item.name}: {formatCurrency(item.value)}
        </span>
      ))}
    </div>
  );
}

export default function DashboardTrendPanel({
  companyId,
}: DashboardTrendPanelProps) {
  const [trendPreset, setTrendPreset] = useState<DashboardTrendPreset>(
    DEFAULT_DASHBOARD_TREND_PRESET,
  );
  const trendQuery = useQuery({
    queryKey: ["finance", companyId || "none", "dashboard-trend", trendPreset],
    enabled: Boolean(companyId),
    placeholderData: (previousData) => previousData,
    staleTime: 30_000,
    refetchInterval: 30_000,
    queryFn: () =>
      fetchJson<DashboardTrendResponse>(
        `/api/dashboard/trend?preset=${trendPreset}`,
      ),
  });
  const trend = trendQuery.data;
  const error = trendQuery.error instanceof Error ? trendQuery.error.message : "";

  return (
    <section
      className="glass-card chart-card dashboard-panel dashboard-chart-panel dashboard-chart-panel--trend"
      aria-label="Tren keuangan"
    >
      <div className="dashboard-trend-panel-header">
        <div className="dashboard-trend-panel-heading">
          <span>Tren keuangan</span>
          <h3 className="chart-card-title">
            {trend?.title || "Memuat tren"}
          </h3>
        </div>
        <DashboardTrendFilter
          value={trendPreset}
          onChange={setTrendPreset}
          isLoading={trendQuery.isFetching}
        />
      </div>

      <div className="dashboard-chart-canvas">
        {error ? (
          <div className="empty-state dashboard-chart-empty">
            <p>Grafik belum bisa dimuat.</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void trendQuery.refetch()}
            >
              Coba lagi
            </button>
          </div>
        ) : trend?.points?.length ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={trend.points}
              margin={{ top: 10, right: 10, left: 20, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
                vertical={false}
              />
              <XAxis
                dataKey="month"
                stroke="var(--text-secondary)"
                fontSize={12}
                tickLine={false}
                axisLine={false}
                minTickGap={28}
              />
              <YAxis
                stroke="var(--text-secondary)"
                fontSize={12}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value) => `Rp${value / 1000000}Jt`}
              />
              <RechartsTooltip content={<DashboardTrendTooltip />} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: "12px" }} />
              <Line
                type="monotone"
                dataKey="income"
                name="Pemasukan"
                stroke="var(--emerald)"
                strokeWidth={3}
                isAnimationActive
                animationDuration={280}
                animationEasing="ease-out"
                dot={{ r: 4, fill: "var(--bg-primary)", strokeWidth: 2 }}
                activeDot={{ r: 6 }}
              />
              <Line
                type="monotone"
                dataKey="expense"
                name="Pengeluaran"
                stroke="var(--rose)"
                strokeWidth={3}
                isAnimationActive
                animationDuration={280}
                animationEasing="ease-out"
                dot={{ r: 4, fill: "var(--bg-primary)", strokeWidth: 2 }}
                activeDot={{ r: 6 }}
              />
              <Line
                type="monotone"
                dataKey="profit"
                name="Selisih"
                stroke="var(--blue)"
                strokeWidth={3}
                isAnimationActive
                animationDuration={280}
                animationEasing="ease-out"
                dot={{ r: 4, fill: "var(--bg-primary)", strokeWidth: 2 }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="empty-state dashboard-chart-empty">
            <p>Belum ada data pada rentang tren ini.</p>
          </div>
        )}
      </div>
    </section>
  );
}
