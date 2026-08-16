import {
  endOfDay,
  endOfMonth,
  startOfDay,
  startOfMonth,
  subMonths,
} from "date-fns";

export type DashboardTrendPreset =
  | "this_month"
  | "last_1_month"
  | "last_month"
  | "last_3_months"
  | "last_6_months"
  | "last_12_months";

export type DashboardTrendMode = "daily" | "monthly";

export type ResolvedDashboardTrend = {
  preset: DashboardTrendPreset;
  start: Date;
  end: Date;
  mode: DashboardTrendMode;
  title: string;
};

export const DASHBOARD_TREND_OPTIONS: {
  value: DashboardTrendPreset;
  label: string;
}[] = [
  { value: "this_month", label: "Bulan ini" },
  { value: "last_1_month", label: "1 bulan terakhir" },
  { value: "last_month", label: "Bulan lalu" },
  { value: "last_3_months", label: "3 bulan terakhir" },
  { value: "last_6_months", label: "6 bulan terakhir" },
  { value: "last_12_months", label: "12 bulan terakhir" },
];

export const DEFAULT_DASHBOARD_TREND_PRESET: DashboardTrendPreset =
  "this_month";

function isDashboardTrendPreset(value: string | null): value is DashboardTrendPreset {
  return DASHBOARD_TREND_OPTIONS.some((option) => option.value === value);
}

export function parseDashboardTrendFromSearchParams(
  searchParams: URLSearchParams,
): DashboardTrendPreset {
  const preset = searchParams.get("preset");
  return isDashboardTrendPreset(preset) ? preset : DEFAULT_DASHBOARD_TREND_PRESET;
}

export function resolveDashboardTrend(
  input?: DashboardTrendPreset,
  now = new Date(),
): ResolvedDashboardTrend {
  const preset = input || DEFAULT_DASHBOARD_TREND_PRESET;

  switch (preset) {
    case "this_month":
      return {
        preset,
        start: startOfMonth(now),
        end: endOfDay(now),
        mode: "daily",
        title: "Tren Bulan Ini",
      };
    case "last_1_month":
      return {
        preset,
        start: startOfDay(subMonths(now, 1)),
        end: endOfDay(now),
        mode: "daily",
        title: "Tren 1 Bulan Terakhir",
      };
    case "last_month": {
      const month = subMonths(now, 1);
      return {
        preset,
        start: startOfMonth(month),
        end: endOfMonth(month),
        mode: "daily",
        title: "Tren Bulan Lalu",
      };
    }
    case "last_3_months":
      return {
        preset,
        start: startOfMonth(subMonths(now, 2)),
        end: endOfDay(now),
        mode: "monthly",
        title: "Tren 3 Bulan Terakhir",
      };
    case "last_12_months":
      return {
        preset,
        start: startOfMonth(subMonths(now, 11)),
        end: endOfDay(now),
        mode: "monthly",
        title: "Tren 12 Bulan Terakhir",
      };
    case "last_6_months":
    default:
      return {
        preset: "last_6_months",
        start: startOfMonth(subMonths(now, 5)),
        end: endOfDay(now),
        mode: "monthly",
        title: "Tren 6 Bulan Terakhir",
      };
  }
}
