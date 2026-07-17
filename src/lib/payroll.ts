import { prisma } from '@/lib/prisma';
import type { Prisma, PrismaClient } from '@prisma/client';
import { resolvePocketForAccount, syncLedgerForTransaction } from '@/lib/allocation-pockets';

export type PayRateType = 'MONTHLY' | 'DAILY' | 'HOURLY';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | 'SICK';
export type PayrollRunStatus = 'DRAFT' | 'PAID' | 'CANCELED';
export type PayrollLineKind = 'ALLOWANCE' | 'DEDUCTION';

type DbClient = PrismaClient | Prisma.TransactionClient;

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

/** Weekdays (Mon–Fri) in period as UTC midnight dates. */
export function workingDaysInPeriod(period: string): Date[] {
  const { start, end } = periodDateRange(period);
  const days: Date[] = [];
  for (let d = new Date(start); d < end; d = new Date(d.getTime() + 86400000)) {
    const dow = d.getUTCDay(); // 0 Sun .. 6 Sat
    if (dow !== 0 && dow !== 6) {
      days.push(new Date(d));
    }
  }
  return days;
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

  // Also count HOURLY hours on weekend overtime if recorded as PRESENT/LATE
  if (input.payRateType === 'HOURLY') {
    for (const row of input.attendance) {
      const key = dateKey(toUtcDateOnly(row.date));
      if (workingKeys.has(key)) continue;
      if (!PAID_ATTENDANCE.includes(row.status)) continue;
      attendanceDays += 1;
      const hours =
        row.hoursWorked != null && Number.isFinite(row.hoursWorked) && row.hoursWorked > 0
          ? row.hoursWorked
          : input.defaultHoursPerDay;
      hoursWorked += hours;
    }
  }

  const lines: PayrollLineDraft[] = [];
  let earnedAmount = 0;

  if (input.payRateType === 'MONTHLY') {
    earnedAmount = input.rateAmount;
    if (absentDays > 0 && workingDays.length > 0) {
      const deduction = roundMoney((input.rateAmount / workingDays.length) * absentDays);
      if (deduction > 0) {
        lines.push({ kind: 'DEDUCTION', name: 'Potongan absen', amount: deduction });
      }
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

export async function ensurePayrollExpenseCategory(companyId: string) {
  const existing = await prisma.category.findFirst({
    where: { companyId, name: 'Gaji Karyawan', type: 'EXPENSE' },
  });
  if (existing) return existing.id;

  const created = await prisma.category.create({
    data: {
      companyId,
      name: 'Gaji Karyawan',
      type: 'EXPENSE',
      icon: 'Users',
      color: '#8b5cf6',
    },
  });
  return created.id;
}

export async function resolvePayrollPocket(
  db: DbClient,
  params: {
    companyId: string;
    accountId: string;
    allocationCategoryId?: string | null;
  }
) {
  return resolvePocketForAccount(db, {
    companyId: params.companyId,
    accountId: params.accountId,
    allocationCategoryId: params.allocationCategoryId,
    requireForMulti: true,
  });
}

export const payrollItemInclude = {
  employee: true,
  lines: { orderBy: [{ kind: 'asc' as const }, { name: 'asc' as const }] },
  transaction: {
    select: {
      id: true,
      amount: true,
      date: true,
      allocationCategoryId: true,
      allocationCategory: { select: { id: true, name: true, color: true } },
    },
  },
} satisfies Prisma.PayrollItemInclude;

export const payrollRunInclude = {
  account: { select: { id: true, name: true, type: true, color: true } },
  allocationCategory: { select: { id: true, name: true, color: true } },
  items: {
    include: payrollItemInclude,
    orderBy: { employee: { name: 'asc' as const } },
  },
} satisfies Prisma.PayrollRunInclude;

export function serializePayrollRun(
  run: Prisma.PayrollRunGetPayload<{ include: typeof payrollRunInclude }>
) {
  const totalNet = run.items.reduce((s, i) => s + i.netAmount, 0);
  const totalGross = run.items.reduce((s, i) => s + i.grossAmount, 0);
  return {
    ...run,
    totalNet,
    totalGross,
    itemCount: run.items.length,
  };
}

export async function createPayrollExpenseTransaction(
  db: DbClient,
  params: {
    companyId: string;
    userId: string;
    employeeName: string;
    period: string;
    amount: number;
    payDate: Date;
    accountId: string;
    allocationCategoryId: string | null;
    categoryId: string;
  }
) {
  const pocket = await resolvePayrollPocket(db, {
    companyId: params.companyId,
    accountId: params.accountId,
    allocationCategoryId: params.allocationCategoryId,
  });
  if (!pocket.ok) {
    throw new Error(pocket.error);
  }

  const created = await db.transaction.create({
    data: {
      date: params.payDate,
      amount: params.amount,
      description: `Gaji: ${params.employeeName} · ${params.period}`,
      type: 'EXPENSE',
      categoryId: params.categoryId,
      accountId: params.accountId,
      allocationCategoryId: pocket.allocationCategoryId,
      companyId: params.companyId,
      createdById: params.userId,
    },
    include: {
      category: true,
      account: true,
      allocationCategory: { select: { id: true, name: true, color: true } },
    },
  });

  await syncLedgerForTransaction(db, created);
  return created;
}
