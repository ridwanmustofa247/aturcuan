import { addMonths, differenceInCalendarDays } from 'date-fns';

export type InterestPeriod = 'DAILY' | 'MONTHLY' | 'YEARLY';
export type InstallmentStatus = 'OPEN' | 'PARTIAL' | 'PAID';

export const INTEREST_PERIODS: InterestPeriod[] = ['DAILY', 'MONTHLY', 'YEARLY'];

export function isInterestPeriod(value: unknown): value is InterestPeriod {
  return typeof value === 'string' && INTEREST_PERIODS.includes(value as InterestPeriod);
}

export function normalizeTenorMonths(tenorMonths?: number | null): number {
  if (tenorMonths == null || !Number.isFinite(tenorMonths)) return 1;
  const n = Math.floor(tenorMonths);
  return Math.max(1, Math.min(360, n));
}

export function roundRupiah(n: number): number {
  return Math.round(n);
}

export function installmentDueDate(issueDate: Date, sequence: number): Date {
  // sequence 1 => issueDate + 1 month, … N => issueDate + N months
  return addMonths(issueDate, sequence);
}

export function calcFlatInterest(params: {
  principal: number;
  ratePercent: number;
  period: InterestPeriod;
  tenorMonths: number;
  issueDate: Date;
}): { totalInterest: number; totalPayable: number; dayCount: number | null } {
  const principal = Math.max(0, params.principal);
  const rate = Math.max(0, params.ratePercent) / 100;
  const tenor = normalizeTenorMonths(params.tenorMonths);

  if (rate === 0 || principal === 0) {
    return { totalInterest: 0, totalPayable: roundRupiah(principal), dayCount: null };
  }

  let totalInterest = 0;
  let dayCount: number | null = null;

  if (params.period === 'MONTHLY') {
    totalInterest = principal * rate * tenor;
  } else if (params.period === 'YEARLY') {
    totalInterest = principal * rate * (tenor / 12);
  } else {
    const lastDue = installmentDueDate(params.issueDate, tenor);
    dayCount = Math.max(0, differenceInCalendarDays(lastDue, params.issueDate));
    totalInterest = principal * rate * dayCount;
  }

  totalInterest = roundRupiah(totalInterest);
  return {
    totalInterest,
    totalPayable: roundRupiah(principal) + totalInterest,
    dayCount,
  };
}

export type ScheduleRow = {
  sequence: number;
  dueDate: Date;
  principalDue: number;
  interestDue: number;
  amountDue: number;
};

export function buildFlatSchedule(params: {
  principal: number;
  ratePercent: number;
  period: InterestPeriod;
  tenorMonths?: number | null;
  issueDate: Date;
}): {
  tenorMonths: number;
  totalInterest: number;
  totalPayable: number;
  dayCount: number | null;
  dueDate: Date;
  installments: ScheduleRow[];
} {
  const tenorMonths = normalizeTenorMonths(params.tenorMonths);
  const principal = roundRupiah(params.principal);
  const { totalInterest, totalPayable, dayCount } = calcFlatInterest({
    principal,
    ratePercent: params.ratePercent,
    period: params.period,
    tenorMonths,
    issueDate: params.issueDate,
  });

  const basePrincipal = Math.floor(principal / tenorMonths);
  const baseInterest = Math.floor(totalInterest / tenorMonths);
  let principalAssigned = 0;
  let interestAssigned = 0;

  const installments: ScheduleRow[] = [];
  for (let i = 1; i <= tenorMonths; i++) {
    const isLast = i === tenorMonths;
    const principalDue = isLast ? principal - principalAssigned : basePrincipal;
    const interestDue = isLast ? totalInterest - interestAssigned : baseInterest;
    principalAssigned += principalDue;
    interestAssigned += interestDue;
    installments.push({
      sequence: i,
      dueDate: installmentDueDate(params.issueDate, i),
      principalDue,
      interestDue,
      amountDue: principalDue + interestDue,
    });
  }

  return {
    tenorMonths,
    totalInterest,
    totalPayable,
    dayCount,
    dueDate: installments[installments.length - 1]?.dueDate ?? params.issueDate,
    installments,
  };
}

export function computeInstallmentStatus(amountDue: number, paidAmount: number): InstallmentStatus {
  if (paidAmount <= 0) return 'OPEN';
  if (paidAmount + 0.0001 >= amountDue) return 'PAID';
  return 'PARTIAL';
}

export type InstallmentForAllocation = {
  id: string;
  sequence: number;
  amountDue: number;
  paidAmount: number;
};

/** Apply payment FIFO across open installments. Returns updates + primary installment id. */
export function allocatePaymentToInstallments(
  installments: InstallmentForAllocation[],
  paymentAmount: number,
  preferredInstallmentId?: string | null
): {
  updates: { id: string; paidAmount: number; status: InstallmentStatus }[];
  primaryInstallmentId: string | null;
} {
  let remaining = paymentAmount;
  const paidMap = new Map(installments.map((r) => [r.id, r.paidAmount]));
  const updatesById = new Map<string, { id: string; paidAmount: number; status: InstallmentStatus }>();
  let primaryInstallmentId: string | null = null;

  const applyTo = (row: InstallmentForAllocation) => {
    if (remaining <= 0) return;
    const current = paidMap.get(row.id) || 0;
    const open = Math.max(0, row.amountDue - current);
    if (open <= 0) return;
    const applied = Math.min(open, remaining);
    const newPaid = current + applied;
    paidMap.set(row.id, newPaid);
    updatesById.set(row.id, {
      id: row.id,
      paidAmount: newPaid,
      status: computeInstallmentStatus(row.amountDue, newPaid),
    });
    if (!primaryInstallmentId) primaryInstallmentId = row.id;
    remaining -= applied;
  };

  const ordered = [...installments].sort((a, b) => a.sequence - b.sequence);
  if (preferredInstallmentId) {
    const preferred = ordered.find((r) => r.id === preferredInstallmentId);
    if (preferred) applyTo(preferred);
  }
  for (const row of ordered) {
    if (preferredInstallmentId && row.id === preferredInstallmentId) continue;
    applyTo(row);
  }

  return { updates: Array.from(updatesById.values()), primaryInstallmentId };
}

/** Rebuild paidAmount/status from payments when a payment is removed (full recalculation). */
export function rebuildInstallmentPaidAmounts(
  installments: InstallmentForAllocation[],
  paymentAmountsByInstallmentId: Map<string, number>,
  orphanPaymentTotal: number
): { id: string; paidAmount: number; status: InstallmentStatus }[] {
  // Start with explicit installment-tagged payments
  const paidMap = new Map<string, number>();
  for (const row of installments) {
    paidMap.set(row.id, paymentAmountsByInstallmentId.get(row.id) || 0);
  }

  // Orphan / FIFO remainder onto earliest open
  let remaining = orphanPaymentTotal;
  const ordered = [...installments].sort((a, b) => a.sequence - b.sequence);
  for (const row of ordered) {
    if (remaining <= 0) break;
    const current = paidMap.get(row.id) || 0;
    const open = Math.max(0, row.amountDue - current);
    if (open <= 0) continue;
    const applied = Math.min(open, remaining);
    paidMap.set(row.id, current + applied);
    remaining -= applied;
  }

  return ordered.map((row) => {
    const paidAmount = paidMap.get(row.id) || 0;
    return {
      id: row.id,
      paidAmount,
      status: computeInstallmentStatus(row.amountDue, paidAmount),
    };
  });
}

export function interestPeriodLabel(period: InterestPeriod): string {
  if (period === 'DAILY') return 'hari';
  if (period === 'YEARLY') return 'tahun';
  return 'bulan';
}

export function formatInterestRate(ratePercent: number, period: InterestPeriod): string {
  if (!ratePercent) return 'Tanpa bunga';
  return `${ratePercent}% / ${interestPeriodLabel(period)}`;
}
