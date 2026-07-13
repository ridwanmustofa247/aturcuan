import {
  differenceInCalendarDays,
  eachDayOfInterval,
  eachMonthOfInterval,
  endOfDay,
  endOfMonth,
  format,
  isValid,
  parseISO,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';
import { id } from 'date-fns/locale';

export type DashboardPeriodPreset =
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export type DashboardPeriodInput = {
  preset: DashboardPeriodPreset;
  startDate?: string;
  endDate?: string;
};

export type ResolvedDashboardPeriod = {
  preset: DashboardPeriodPreset;
  start: Date;
  end: Date;
  label: string;
  compareStart: Date;
  compareEnd: Date;
  compareLabel: string;
  budgetPeriod: string;
  trendMode: 'daily' | 'monthly';
  trendTitle: string;
};

export const DASHBOARD_PERIOD_OPTIONS: {
  value: DashboardPeriodPreset;
  label: string;
}[] = [
  { value: 'today', label: 'Hari ini' },
  { value: 'yesterday', label: 'Kemarin' },
  { value: 'last7days', label: '7 hari terakhir' },
  { value: 'this_month', label: 'Bulan ini' },
  { value: 'last_month', label: 'Bulan lalu' },
  { value: 'custom', label: 'Custom tanggal' },
];

const DEFAULT_PRESET: DashboardPeriodPreset = 'this_month';

function parseDateOnly(value: string): Date | null {
  const parsed = parseISO(value);
  return isValid(parsed) ? parsed : null;
}

function formatRangeLabel(start: Date, end: Date): string {
  if (format(start, 'yyyy-MM-dd') === format(end, 'yyyy-MM-dd')) {
    return format(start, 'd MMMM yyyy', { locale: id });
  }
  if (format(start, 'yyyy-MM') === format(end, 'yyyy-MM')) {
    return `${format(start, 'd', { locale: id })}–${format(end, 'd MMMM yyyy', { locale: id })}`;
  }
  return `${format(start, 'd MMM yyyy', { locale: id })} – ${format(end, 'd MMM yyyy', { locale: id })}`;
}

function previousRange(start: Date, end: Date): { compareStart: Date; compareEnd: Date } {
  const span = differenceInCalendarDays(end, start) + 1;
  const compareEnd = endOfDay(subDays(start, 1));
  const compareStart = startOfDay(subDays(compareEnd, span - 1));
  return { compareStart, compareEnd };
}

export function resolveDashboardPeriod(
  input?: Partial<DashboardPeriodInput>,
  now = new Date()
): ResolvedDashboardPeriod {
  const preset = input?.preset || DEFAULT_PRESET;

  let start: Date;
  let end: Date;
  let compareStart: Date;
  let compareEnd: Date;
  let compareLabel: string;
  let trendMode: 'daily' | 'monthly';
  let trendTitle: string;

  switch (preset) {
    case 'today': {
      start = startOfDay(now);
      end = endOfDay(now);
      compareStart = startOfDay(subDays(now, 1));
      compareEnd = endOfDay(subDays(now, 1));
      compareLabel = 'vs kemarin';
      trendMode = 'daily';
      trendTitle = 'Tren 7 Hari Terakhir';
      break;
    }
    case 'yesterday': {
      const day = subDays(now, 1);
      start = startOfDay(day);
      end = endOfDay(day);
      compareStart = startOfDay(subDays(day, 1));
      compareEnd = endOfDay(subDays(day, 1));
      compareLabel = 'vs hari sebelumnya';
      trendMode = 'daily';
      trendTitle = 'Tren 7 Hari Terakhir';
      break;
    }
    case 'last7days': {
      end = endOfDay(now);
      start = startOfDay(subDays(now, 6));
      ({ compareStart, compareEnd } = previousRange(start, end));
      compareLabel = 'vs 7 hari sebelumnya';
      trendMode = 'daily';
      trendTitle = 'Tren 7 Hari Terakhir';
      break;
    }
    case 'last_month': {
      const month = subMonths(now, 1);
      start = startOfMonth(month);
      end = endOfMonth(month);
      const prevMonth = subMonths(month, 1);
      compareStart = startOfMonth(prevMonth);
      compareEnd = endOfMonth(prevMonth);
      compareLabel = 'vs bulan sebelumnya';
      trendMode = 'monthly';
      trendTitle = 'Tren 6 Bulan Terakhir';
      break;
    }
    case 'custom': {
      const customStart = input?.startDate ? parseDateOnly(input.startDate) : null;
      const customEnd = input?.endDate ? parseDateOnly(input.endDate) : null;
      if (!customStart || !customEnd || customStart > customEnd) {
        return resolveDashboardPeriod({ preset: 'this_month' }, now);
      }
      start = startOfDay(customStart);
      end = endOfDay(customEnd);
      ({ compareStart, compareEnd } = previousRange(start, end));
      compareLabel = 'vs periode sebelumnya';
      const span = differenceInCalendarDays(end, start) + 1;
      trendMode = span <= 31 ? 'daily' : 'monthly';
      trendTitle = trendMode === 'daily' ? 'Tren Harian' : 'Tren Bulanan';
      break;
    }
    case 'this_month':
    default: {
      start = startOfMonth(now);
      end = endOfDay(now);
      const prevMonth = subMonths(now, 1);
      compareStart = startOfMonth(prevMonth);
      const compareDay = Math.min(
        now.getDate(),
        differenceInCalendarDays(endOfMonth(prevMonth), startOfMonth(prevMonth)) + 1
      );
      compareEnd = endOfDay(new Date(prevMonth.getFullYear(), prevMonth.getMonth(), compareDay));
      compareLabel = 'vs bulan lalu';
      trendMode = 'monthly';
      trendTitle = 'Tren 6 Bulan Terakhir';
      break;
    }
  }

  return {
    preset,
    start,
    end,
    label: formatRangeLabel(start, end),
    compareStart,
    compareEnd,
    compareLabel,
    budgetPeriod: format(end, 'yyyy-MM'),
    trendMode,
    trendTitle,
  };
}

export function parseDashboardPeriodFromSearchParams(
  searchParams: URLSearchParams
): DashboardPeriodInput {
  const preset = searchParams.get('preset') as DashboardPeriodPreset | null;
  const validPresets = DASHBOARD_PERIOD_OPTIONS.map((o) => o.value);
  return {
    preset: preset && validPresets.includes(preset) ? preset : DEFAULT_PRESET,
    startDate: searchParams.get('start') || undefined,
    endDate: searchParams.get('end') || undefined,
  };
}

export function buildDashboardPeriodQuery(input: DashboardPeriodInput): string {
  const params = new URLSearchParams();
  params.set('preset', input.preset);
  if (input.preset === 'custom' && input.startDate && input.endDate) {
    params.set('start', input.startDate);
    params.set('end', input.endDate);
  }
  return params.toString();
}

export function getDailyTrendDays(period: ResolvedDashboardPeriod, now = new Date()): Date[] {
  if (period.preset === 'today' || period.preset === 'yesterday') {
    const anchor = period.preset === 'today' ? now : subDays(now, 1);
    return eachDayOfInterval({
      start: startOfDay(subDays(anchor, 6)),
      end: endOfDay(anchor),
    });
  }
  return eachDayOfInterval({ start: period.start, end: period.end });
}

export function getMonthlyTrendMonths(period: ResolvedDashboardPeriod, now = new Date()): Date[] {
  const anchor = period.preset === 'last_month' ? period.end : now;
  const months: Date[] = [];
  for (let i = 5; i >= 0; i--) {
    months.push(startOfMonth(subMonths(anchor, i)));
  }
  return months;
}

export function getCustomMonthlyTrendMonths(period: ResolvedDashboardPeriod): Date[] {
  return eachMonthOfInterval({ start: startOfMonth(period.start), end: startOfMonth(period.end) });
}
