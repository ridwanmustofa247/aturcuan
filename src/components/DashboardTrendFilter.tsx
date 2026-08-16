"use client";

import { ChevronDown } from "lucide-react";
import {
  DASHBOARD_TREND_OPTIONS,
  type DashboardTrendPreset,
} from "@/lib/dashboard-trend";

type DashboardTrendFilterProps = {
  value: DashboardTrendPreset;
  onChange: (preset: DashboardTrendPreset) => void;
  isLoading?: boolean;
};

export default function DashboardTrendFilter({
  value,
  onChange,
  isLoading = false,
}: DashboardTrendFilterProps) {
  return (
    <div className="dashboard-trend-filter-wrap">
      <div className="dashboard-trend-filter">
        <select
          value={value}
          aria-label="Rentang tren"
          onChange={(event) =>
            onChange(event.target.value as DashboardTrendPreset)
          }
        >
          {DASHBOARD_TREND_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown size={14} aria-hidden />
      </div>
      {isLoading ? (
        <span className="dashboard-trend-filter-status" role="status">
          Memuat tren
        </span>
      ) : null}
    </div>
  );
}
