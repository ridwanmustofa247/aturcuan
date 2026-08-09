/** Client-safe payroll helpers (no Prisma / Node-only deps). */

export type PayRateType = 'MONTHLY' | 'DAILY' | 'HOURLY';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | 'SICK';
export type PayrollRunStatus = 'DRAFT' | 'PAID' | 'CANCELED';
export type PayrollLineKind = 'ALLOWANCE' | 'DEDUCTION';

export const PAY_RATE_TYPES: PayRateType[] = ['MONTHLY', 'DAILY', 'HOURLY'];
export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'PRESENT',
  'ABSENT',
  'LATE',
  'LEAVE',
  'SICK',
];

export const PAID_ATTENDANCE: AttendanceStatus[] = ['PRESENT', 'LATE'];

export function isPayRateType(value: unknown): value is PayRateType {
  return typeof value === 'string' && PAY_RATE_TYPES.includes(value as PayRateType);
}

export function isAttendanceStatus(value: unknown): value is AttendanceStatus {
  return typeof value === 'string' && ATTENDANCE_STATUSES.includes(value as AttendanceStatus);
}

export function payRateTypeLabel(type: PayRateType | string) {
  if (type === 'DAILY') return 'Harian';
  if (type === 'HOURLY') return 'Per jam';
  return 'Bulanan';
}

export function attendanceStatusLabel(status: AttendanceStatus | string) {
  switch (status) {
    case 'PRESENT':
      return 'Hadir';
    case 'ABSENT':
      return 'Absen';
    case 'LATE':
      return 'Telat';
    case 'LEAVE':
      return 'Izin';
    case 'SICK':
      return 'Sakit';
    default:
      return status;
  }
}

/** Parse YYYY-MM into UTC date bounds (start inclusive, end exclusive). */
export function periodDateRange(period: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) throw new Error('Periode tidak valid');
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) throw new Error('Periode tidak valid');
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  return { start, end, year, month };
}

/** All calendar days in period as UTC midnight dates. */
export function calendarDaysInPeriod(period: string): Date[] {
  const { start, end } = periodDateRange(period);
  const days: Date[] = [];
  for (let d = new Date(start); d < end; d = new Date(d.getTime() + 86400000)) {
    days.push(new Date(d));
  }
  return days;
}

/** Weekdays (Mon–Fri) in period as UTC midnight dates. */
export function workingDaysInPeriod(period: string): Date[] {
  return calendarDaysInPeriod(period).filter((d) => {
    const dow = d.getUTCDay(); // 0 Sun .. 6 Sat
    return dow !== 0 && dow !== 6;
  });
}

/** Sunday check for YYYY-MM-DD / Date (UTC). */
export function isSundayDate(input: string | Date): boolean {
  return toUtcDateOnly(input).getUTCDay() === 0;
}

/** Local calendar "today" as YYYY-MM-DD (matches user timezone). */
export function todayDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Whether the given date is today in the user's local calendar. */
export function isTodayDate(input: string | Date, now = new Date()): boolean {
  const key =
    typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input)
      ? input.slice(0, 10)
      : dateKey(toUtcDateOnly(input));
  return key === todayDateKey(now);
}

export function toUtcDateOnly(input: string | Date): Date {
  if (typeof input === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input);
    if (m) {
      return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    }
  }
  const d = new Date(input);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function dateKey(d: Date) {
  return d.toISOString().slice(0, 10);
}

export type AttendanceInput = {
  date: Date;
  status: AttendanceStatus;
  hoursWorked?: number | null;
};

export type PayrollCalcInput = {
  payRateType: PayRateType;
  rateAmount: number;
  defaultHoursPerDay: number;
  period: string;
  attendance: AttendanceInput[];
  /** Tunjangan harian (MONTHLY) — dikali hari hadir */
  dailyTransportAllowance?: number;
  dailyMealAllowance?: number;
};

export type PayrollLineDraft = {
  kind: PayrollLineKind;
  name: string;
  amount: number;
};

export type PayrollCalcResult = {
  attendanceDays: number;
  absentDays: number;
  hoursWorked: number;
  earnedAmount: number;
  lines: PayrollLineDraft[];
  grossAmount: number;
  deductionTotal: number;
  netAmount: number;
};

function roundMoney(n: number) {
  return Math.round(n * 100) / 100;
}

function formatPlainIdr(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function calculatePayrollAmounts(input: PayrollCalcInput): PayrollCalcResult {
  const workingDays = workingDaysInPeriod(input.period);
  const workingKeys = new Set(workingDays.map(dateKey));
  const byDate = new Map<string, AttendanceInput>();
  for (const row of input.attendance) {
    byDate.set(dateKey(toUtcDateOnly(row.date)), row);
  }

  let attendanceDays = 0;
  let absentDays = 0;
  let hoursWorked = 0;

  for (const day of workingDays) {
    const key = dateKey(day);
    const row = byDate.get(key);
    if (!row) continue;
    if (PAID_ATTENDANCE.includes(row.status)) {
      attendanceDays += 1;
      if (input.payRateType === 'HOURLY') {
        const hours =
          row.hoursWorked != null && Number.isFinite(row.hoursWorked) && row.hoursWorked > 0
            ? row.hoursWorked
            : input.defaultHoursPerDay;
        hoursWorked += hours;
      }
    } else if (row.status === 'ABSENT') {
      absentDays += 1;
    }
  }

  // Daily workers are paid for every day they actually worked, including
  // weekends. Hourly workers likewise keep weekend overtime hours. The old
  // logic only visited Mon–Fri for DAILY, which dropped weekend attendance
  // (for example, 5 entered days could become 3 counted days).
  if (input.payRateType === 'MONTHLY' || input.payRateType === 'DAILY' || input.payRateType === 'HOURLY') {
    for (const row of input.attendance) {
      const key = dateKey(toUtcDateOnly(row.date));
      if (workingKeys.has(key)) continue;
      if (!PAID_ATTENDANCE.includes(row.status)) continue;
      attendanceDays += 1;
      if (input.payRateType === 'HOURLY') {
        const hours =
          row.hoursWorked != null && Number.isFinite(row.hoursWorked) && row.hoursWorked > 0
            ? row.hoursWorked
            : input.defaultHoursPerDay;
        hoursWorked += hours;
      }
    }
  }

  const lines: PayrollLineDraft[] = [];
  let earnedAmount = 0;

  if (input.payRateType === 'MONTHLY') {
    earnedAmount = input.rateAmount;
    if (absentDays > 0 && workingDays.length > 0) {
      const perDay = roundMoney(input.rateAmount / workingDays.length);
      const deduction = roundMoney(perDay * absentDays);
      if (deduction > 0) {
        lines.push({
          kind: 'DEDUCTION',
          name: `Potongan absen (${absentDays} hari x ${formatPlainIdr(perDay)})`,
          amount: deduction,
        });
      }
    }
    const transport = Number(input.dailyTransportAllowance) || 0;
    const meal = Number(input.dailyMealAllowance) || 0;
    if (transport > 0 && attendanceDays > 0) {
      lines.push({
        kind: 'ALLOWANCE',
        name: `Tunjangan transport (${attendanceDays} hari x ${formatPlainIdr(transport)})`,
        amount: roundMoney(transport * attendanceDays),
      });
    }
    if (meal > 0 && attendanceDays > 0) {
      lines.push({
        kind: 'ALLOWANCE',
        name: `Tunjangan makan (${attendanceDays} hari x ${formatPlainIdr(meal)})`,
        amount: roundMoney(meal * attendanceDays),
      });
    }
  } else if (input.payRateType === 'DAILY') {
    earnedAmount = roundMoney(input.rateAmount * attendanceDays);
  } else {
    earnedAmount = roundMoney(input.rateAmount * hoursWorked);
  }

  return finalizePayrollAmounts({
    attendanceDays,
    absentDays,
    hoursWorked: roundMoney(hoursWorked),
    earnedAmount: roundMoney(earnedAmount),
    lines,
  });
}

export function finalizePayrollAmounts(params: {
  attendanceDays: number;
  absentDays: number;
  hoursWorked: number;
  earnedAmount: number;
  lines: PayrollLineDraft[];
}): PayrollCalcResult {
  const allowanceTotal = params.lines
    .filter((l) => l.kind === 'ALLOWANCE')
    .reduce((s, l) => s + l.amount, 0);
  const deductionTotal = params.lines
    .filter((l) => l.kind === 'DEDUCTION')
    .reduce((s, l) => s + l.amount, 0);
  const grossAmount = roundMoney(params.earnedAmount + allowanceTotal);
  const netAmount = roundMoney(Math.max(0, grossAmount - deductionTotal));

  return {
    attendanceDays: params.attendanceDays,
    absentDays: params.absentDays,
    hoursWorked: params.hoursWorked,
    earnedAmount: roundMoney(params.earnedAmount),
    lines: params.lines.map((l) => ({ ...l, amount: roundMoney(l.amount) })),
    grossAmount,
    deductionTotal: roundMoney(deductionTotal),
    netAmount,
  };
}
