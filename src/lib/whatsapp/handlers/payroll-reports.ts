import { format } from 'date-fns';
import { computeAccountBalances } from '@/lib/accounts';
import { removeLedgerForTransaction } from '@/lib/allocation-pockets';
import { getCompanyDebtSummaries } from '@/lib/debts';
import {
  calculatePayrollAmounts,
  attendanceStatusLabel,
  isAttendanceStatus,
  isPayRateType,
  payRateTypeLabel,
  periodDateRange,
  toUtcDateOnly,
  type AttendanceStatus,
  type PayRateType,
} from '@/lib/payroll';
import {
  createPayrollExpenseTransaction,
  ensurePayrollExpenseCategory,
  payrollRunInclude,
  resolvePayrollPocket,
  serializePayrollRun,
} from '@/lib/payroll-server';
import { prisma } from '@/lib/prisma';
import { requireAccountWritable } from '@/lib/subscription/resource-lock';
import { getConfiguredPlanLimits } from '@/lib/subscription/plan-entitlements';
import { countMonthlyTransactions, getEffectivePlanForCompany } from '@/lib/subscription/service';
import { getDebtTransactionIds, whereOperatingTransactionStrict } from '@/lib/transactions/filters';
import type { WhatsAppActor } from '../auth';
import type { AiParseResult } from '../ai-parse';
import { formatRp, type FinanceAction } from '../types';
import { resolveExplicitReference } from './helpers';

const PAGE_SIZE = 10;
const shortId = (id: string) => id.slice(0, 8);
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const currentPeriod = () => format(new Date(), 'yyyy-MM');
const dateKey = (date = new Date()) => format(date, 'yyyy-MM-dd');

function safePeriod(value?: string) {
  if (value) {
    try {
      periodDateRange(value);
      return value;
    } catch {
      // Fall through to the current month for malformed AI output.
    }
  }
  return currentPeriod();
}

function pageMeta(page = 1) {
  const safe = Math.max(1, Math.floor(page));
  return { page: safe, skip: (safe - 1) * PAGE_SIZE };
}

function pageFooter(page: number, count: number) {
  return count === PAGE_SIZE
    ? `\n\nHalaman ${page}. Ketik ulang dengan "halaman ${page + 1}" untuk lanjut.`
    : `\n\nHalaman ${page}.`;
}

async function resolveEmployee(companyId: string, hint?: string, reference?: string) {
  const rows = await prisma.employee.findMany({ where: { companyId }, take: 300 });
  if (reference) return resolveExplicitReference(rows, reference);
  if (!hint) return null;
  const key = normalize(hint);
  const exact = rows.find((row) => normalize(row.name) === key);
  if (exact) return exact;
  const matches = rows.filter((row) => normalize(row.name).includes(key) || key.includes(normalize(row.name)));
  return matches.length === 1 ? matches[0] : null;
}

async function resolveAccount(companyId: string, hint?: string) {
  if (!hint) return null;
  const rows = await prisma.account.findMany({ where: { companyId } });
  const key = normalize(hint);
  const exact = rows.find((row) => normalize(row.name) === key);
  if (exact) return exact;
  const matches = rows.filter((row) => normalize(row.name).includes(key) || key.includes(normalize(row.name)));
  return matches.length === 1 ? matches[0] : null;
}

async function resolvePayrollRun(companyId: string, reference?: string) {
  if (!reference) return null;
  return resolveExplicitReference(
    await prisma.payrollRun.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, take: 200 }),
    reference
  );
}

export function payrollFeature(intent: AiParseResult['intent']): 'payroll' | null {
  return /(employee|attendance|payroll)/.test(intent) ? 'payroll' : null;
}

export function isPayrollWriteIntent(intent: AiParseResult['intent']) {
  return /^(create|update|delete|pay|upsert|clear)_/.test(intent) && payrollFeature(intent) === 'payroll';
}

export function isPayrollAction(action: FinanceAction) {
  return /(employee|attendance|payroll)/.test(action.kind);
}

export function isSensitivePayrollAction(action: FinanceAction) {
  return ['delete_employee', 'clear_attendance', 'delete_payroll_run'].includes(action.kind);
}

export async function handlePayrollReportRead(actor: WhatsAppActor, parsed: AiParseResult) {
  const { page, skip } = pageMeta(parsed.page);
  if (parsed.intent === 'list_employees') {
    const rows = await prisma.employee.findMany({
      where: { companyId: actor.companyId },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
      skip,
      take: PAGE_SIZE,
    });
    return rows.length
      ? `Karyawan:\n${rows.map((r) => `• [${shortId(r.id)}] ${r.name} · ${payRateTypeLabel(r.payRateType)} ${formatRp(r.rateAmount)} · ${r.status}`).join('\n')}${pageFooter(page, rows.length)}`
      : `Tidak ada karyawan di halaman ${page}.`;
  }
  if (parsed.intent === 'detail_employee') {
    const row = await resolveEmployee(actor.companyId, undefined, parsed.reference);
    return row
      ? `Karyawan [${shortId(row.id)}]\n• ${row.name}\n• Jabatan: ${row.roleTitle || '-'}\n• Gaji: ${payRateTypeLabel(row.payRateType)} ${formatRp(row.rateAmount)}\n• Telepon: ${row.phone || '-'}\n• Status: ${row.status}`
      : 'ID karyawan tidak ditemukan atau ambigu.';
  }
  if (parsed.intent === 'list_attendance') {
    const period = safePeriod(parsed.period || (parsed.date ? parsed.date.slice(0, 7) : undefined));
    const { start, end } = periodDateRange(period);
    const rows = await prisma.attendanceRecord.findMany({
      where: {
        companyId: actor.companyId,
        date: parsed.date ? toUtcDateOnly(parsed.date) : { gte: start, lt: end },
      },
      include: { employee: true },
      orderBy: [{ date: 'desc' }, { employee: { name: 'asc' } }],
      skip,
      take: PAGE_SIZE,
    });
    return rows.length
      ? `Absensi ${parsed.date || period}:\n${rows.map((r) => `• ${format(r.date, 'yyyy-MM-dd')} · ${r.employee.name}: ${attendanceStatusLabel(r.status)}${r.hoursWorked != null ? ` (${r.hoursWorked} jam)` : ''}`).join('\n')}${pageFooter(page, rows.length)}`
      : `Belum ada absensi untuk ${parsed.date || period}.`;
  }
  if (parsed.intent === 'list_payroll_runs' || parsed.intent === 'payroll_report') {
    const rows = await prisma.payrollRun.findMany({
      where: { companyId: actor.companyId, ...(parsed.period ? { period: safePeriod(parsed.period) } : {}) },
      include: { items: { select: { netAmount: true } } },
      orderBy: { period: 'desc' },
      skip,
      take: PAGE_SIZE,
    });
    return rows.length
      ? `Payroll${parsed.period ? ` ${parsed.period}` : ''}:\n${rows.map((r) => `• [${shortId(r.id)}] ${r.period} · ${r.status} · ${formatRp(r.items.reduce((sum, item) => sum + item.netAmount, 0))} (${r.items.length} karyawan)`).join('\n')}${pageFooter(page, rows.length)}`
      : 'Belum ada payroll.';
  }
  if (parsed.intent === 'detail_payroll_run') {
    const basic = await resolvePayrollRun(actor.companyId, parsed.reference);
    if (!basic) return 'ID payroll tidak ditemukan atau ambigu.';
    const run = await prisma.payrollRun.findFirst({
      where: { id: basic.id, companyId: actor.companyId },
      include: payrollRunInclude,
    });
    if (!run) return 'Payroll tidak ditemukan.';
    const data = serializePayrollRun(run);
    const items = data.items.slice(0, 10);
    return `Payroll [${shortId(data.id)}] ${data.period}\n• Status: ${data.status}\n• Tanggal bayar: ${format(data.payDate, 'yyyy-MM-dd')}\n• Rekening: ${data.account?.name || '-'}\n• Total netto: ${formatRp(data.totalNet)}\n${items.map((item) => `  - ${item.employee.name}: ${formatRp(item.netAmount)}`).join('\n')}${data.items.length > items.length ? `\n  …dan ${data.items.length - items.length} lainnya` : ''}`;
  }
  if (parsed.intent === 'dashboard_summary') {
    const period = safePeriod(parsed.period);
    const totals = await loadReportTotals(actor.companyId, period);
    const balances = await computeAccountBalances(actor.companyId);
    return `Ringkasan ${period}:\n• Pemasukan: ${formatRp(totals.totalIncome)}\n• Pengeluaran: ${formatRp(totals.totalExpense)}\n• Laba/rugi: ${formatRp(totals.totalIncome - totals.totalExpense)}\n• Total saldo: ${formatRp(balances.reduce((sum, row) => sum + row.balance, 0))}`;
  }
  if (parsed.intent === 'profit_loss_report' || parsed.intent === 'cash_flow_report') {
    const period = safePeriod(parsed.period);
    const totals = await loadReportTotals(actor.companyId, period);
    const title = parsed.intent === 'profit_loss_report' ? 'Laporan laba rugi' : 'Arus kas';
    const netLabel = parsed.intent === 'profit_loss_report' ? 'Laba/rugi bersih' : 'Perubahan kas bersih';
    return `${title} ${period}:\n\nMasuk:\n${formatCategories(totals.incomeByCategory)}\nTotal: ${formatRp(totals.totalIncome)}\n\nKeluar:\n${formatCategories(totals.expenseByCategory)}\nTotal: ${formatRp(totals.totalExpense)}\n\n${netLabel}: ${formatRp(totals.totalIncome - totals.totalExpense)}`;
  }
  if (parsed.intent === 'debt_report') {
    const summary = await getCompanyDebtSummaries(actor.companyId);
    return `Ringkasan utang/piutang:\n• Utang tersisa: ${formatRp(summary.outstandingUtang)}\n• Piutang tersisa: ${formatRp(summary.outstandingPiutang)}\n• Aktif: ${summary.openCount}\n• Jatuh tempo ≤7 hari: ${summary.dueSoonCount}`;
  }
  if (parsed.intent === 'invoice_report') {
    const rows = await prisma.invoice.findMany({
      where: { companyId: actor.companyId, status: { in: ['SENT', 'PARTIAL', 'OVERDUE'] } },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
      skip,
      take: PAGE_SIZE,
    });
    return rows.length
      ? `Invoice belum lunas:\n${rows.map((r) => `• [${shortId(r.id)}] ${r.invoiceNumber} · ${r.customerName} · ${formatRp(r.balanceDue.toNumber())} · ${r.status}`).join('\n')}${pageFooter(page, rows.length)}`
      : 'Tidak ada invoice belum lunas.';
  }
  return null;
}

async function loadReportTotals(companyId: string, period: string) {
  const { start, end } = periodDateRange(period);
  const debtIds = await getDebtTransactionIds(companyId);
  const rows = await prisma.transaction.findMany({
    where: whereOperatingTransactionStrict({ companyId, date: { gte: start, lt: end } }, debtIds),
    include: { category: true },
  });
  const income = new Map<string, number>();
  const expense = new Map<string, number>();
  for (const row of rows) {
    const target = row.type === 'INCOME' ? income : expense;
    target.set(row.category.name, (target.get(row.category.name) || 0) + row.amount);
  }
  const sorted = (map: Map<string, number>) =>
    [...map.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  const incomeByCategory = sorted(income);
  const expenseByCategory = sorted(expense);
  return {
    incomeByCategory,
    expenseByCategory,
    totalIncome: incomeByCategory.reduce((sum, row) => sum + row.amount, 0),
    totalExpense: expenseByCategory.reduce((sum, row) => sum + row.amount, 0),
  };
}

function formatCategories(rows: Array<{ name: string; amount: number }>) {
  if (!rows.length) return '• Tidak ada';
  const visible = rows.slice(0, 8);
  return `${visible.map((row) => `• ${row.name}: ${formatRp(row.amount)}`).join('\n')}${rows.length > visible.length ? `\n• …${rows.length - visible.length} kategori lainnya` : ''}`;
}

export async function preparePayrollAction(
  actor: WhatsAppActor,
  parsed: AiParseResult
): Promise<{ action?: FinanceAction; reply: string }> {
  const confirm = (action: FinanceAction, lines: string[]) => ({
    action,
    reply: `Preview:\n${lines.map((line) => `• ${line}`).join('\n')}\n\nBalas *YA* untuk lanjut atau *BATAL*.`,
  });
  if (parsed.intent === 'create_employee') {
    if (!parsed.name || !parsed.payRateType || !parsed.amount || parsed.amount < 0) {
      return { reply: 'Format: tambah karyawan Budi gaji bulanan 3jt' };
    }
    return confirm(
      { kind: 'create_employee', name: parsed.name, payRateType: parsed.payRateType, rateAmount: parsed.amount, phone: parsed.phone, roleTitle: parsed.description },
      [`Tambah karyawan ${parsed.name}`, `${payRateTypeLabel(parsed.payRateType)} ${formatRp(parsed.amount)}`]
    );
  }
  if (parsed.intent === 'update_employee' || parsed.intent === 'delete_employee') {
    const row = await resolveEmployee(actor.companyId, undefined, parsed.reference);
    if (!row) return { reply: 'ID karyawan tidak ditemukan atau ambigu.' };
    if (parsed.intent === 'delete_employee') {
      return confirm({ kind: 'delete_employee', employeeId: row.id }, [`HAPUS/nonaktifkan ${row.name}`, 'Dilanjutkan dengan OTP email']);
    }
    if (!parsed.name && !parsed.payRateType && parsed.amount === undefined && !parsed.employeeStatus) {
      return { reply: 'Sebutkan perubahan nama, gaji, atau status.' };
    }
    return confirm(
      { kind: 'update_employee', employeeId: row.id, name: parsed.name, payRateType: parsed.payRateType, rateAmount: parsed.amount, status: parsed.employeeStatus },
      [`Ubah karyawan ${row.name}`, parsed.name ? `Nama: ${parsed.name}` : `Gaji/status akan diperbarui`]
    );
  }
  if (parsed.intent === 'upsert_attendance' || parsed.intent === 'clear_attendance') {
    const employee = await resolveEmployee(actor.companyId, parsed.name);
    if (!employee) return { reply: 'Karyawan tidak ditemukan atau namanya ambigu.' };
    if (!parsed.date || Number.isNaN(toUtcDateOnly(parsed.date).getTime())) {
      return { reply: 'Tanggal absensi wajib dan harus valid.' };
    }
    if (parsed.intent === 'clear_attendance') {
      return confirm(
        { kind: 'clear_attendance', employeeId: employee.id, employeeName: employee.name, date: parsed.date },
        [`HAPUS absensi ${employee.name}`, `Tanggal: ${parsed.date}`, 'Dilanjutkan dengan OTP email']
      );
    }
    if (!parsed.attendanceStatus || parsed.attendanceStatus === 'CLEAR' || !isAttendanceStatus(parsed.attendanceStatus)) {
      return { reply: 'Status absensi tidak valid.' };
    }
    if (parsed.hoursWorked !== undefined && (parsed.hoursWorked < 0 || parsed.hoursWorked > 24)) {
      return { reply: 'Jam kerja harus 0–24.' };
    }
    return confirm(
      { kind: 'upsert_attendance', employeeId: employee.id, employeeName: employee.name, date: parsed.date, status: parsed.attendanceStatus, hoursWorked: parsed.hoursWorked },
      [`${employee.name}: ${attendanceStatusLabel(parsed.attendanceStatus)}`, `Tanggal: ${parsed.date}`, ...(parsed.hoursWorked !== undefined ? [`Jam: ${parsed.hoursWorked}`] : [])]
    );
  }
  if (parsed.intent === 'create_payroll_run') {
    const period = parsed.period || '';
    try {
      periodDateRange(period);
    } catch {
      return { reply: 'Periode tidak valid. Gunakan format YYYY-MM.' };
    }
    const existing = await prisma.payrollRun.findUnique({ where: { companyId_period: { companyId: actor.companyId, period } } });
    if (existing) return { reply: `Payroll ${period} sudah ada: [${shortId(existing.id)}].` };
    const active = await prisma.employee.count({ where: { companyId: actor.companyId, status: 'ACTIVE' } });
    if (!active) return { reply: 'Belum ada karyawan aktif. Tambah karyawan dulu.' };
    return confirm({ kind: 'create_payroll_run', period, payDate: dateKey() }, [`Buat payroll ${period}`, `${active} karyawan aktif`, `Tanggal bayar: ${dateKey()}`]);
  }
  if (parsed.intent === 'pay_payroll_run') {
    const [run, account] = await Promise.all([
      resolvePayrollRun(actor.companyId, parsed.reference),
      resolveAccount(actor.companyId, parsed.account),
    ]);
    if (!run) return { reply: 'ID payroll tidak ditemukan atau ambigu.' };
    if (!account) return { reply: 'Rekening sumber tidak ditemukan atau ambigu.' };
    if (run.status !== 'DRAFT') return { reply: 'Hanya payroll draft yang dapat dibayar.' };
    const total = await prisma.payrollItem.aggregate({ where: { payrollRunId: run.id, netAmount: { gt: 0 } }, _sum: { netAmount: true }, _count: true });
    if (!total._count) return { reply: 'Tidak ada gaji netto yang dapat dibayar.' };
    return confirm(
      { kind: 'pay_payroll_run', payrollRunId: run.id, period: run.period, accountId: account.id, accountName: account.name, payDate: dateKey() },
      [`Bayar payroll ${run.period}`, `${total._count} karyawan · ${formatRp(total._sum.netAmount || 0)}`, `Dari: ${account.name}`]
    );
  }
  if (parsed.intent === 'delete_payroll_run') {
    const run = await resolvePayrollRun(actor.companyId, parsed.reference);
    if (!run) return { reply: 'ID payroll tidak ditemukan atau ambigu.' };
    if (run.status === 'CANCELED') return { reply: 'Payroll sudah dibatalkan.' };
    return confirm(
      { kind: 'delete_payroll_run', payrollRunId: run.id, period: run.period },
      [`${run.status === 'PAID' ? 'BATALKAN' : 'HAPUS'} payroll ${run.period}`, run.status === 'PAID' ? 'Transaksi gaji akan dibalik sesuai aturan web' : 'Draft akan dihapus', 'Dilanjutkan dengan OTP email']
    );
  }
  return { reply: parsed.clarifyQuestion || 'Perintah payroll belum lengkap.' };
}

export async function executePayrollAction(
  actor: WhatsAppActor,
  action: FinanceAction
): Promise<{ ok: boolean; reply: string; resourceId?: string }> {
  if (action.kind === 'create_employee') {
    if (action.name.trim().length < 2 || !isPayRateType(action.payRateType) || !Number.isFinite(action.rateAmount) || action.rateAmount < 0) {
      return { ok: false, reply: 'Data karyawan tidak valid.' };
    }
    const row = await prisma.employee.create({
      data: { companyId: actor.companyId, name: action.name.trim(), phone: action.phone?.trim() || null, roleTitle: action.roleTitle?.trim() || null, payRateType: action.payRateType, rateAmount: action.rateAmount },
    });
    return { ok: true, reply: `Karyawan ${row.name} ditambahkan ✅`, resourceId: row.id };
  }
  if (action.kind === 'update_employee') {
    const row = await prisma.employee.findFirst({ where: { id: action.employeeId, companyId: actor.companyId } });
    if (!row) return { ok: false, reply: 'Karyawan tidak ditemukan.' };
    const name = action.name?.trim() || row.name;
    const payRateType = action.payRateType || row.payRateType;
    const rateAmount = action.rateAmount ?? row.rateAmount;
    if (name.length < 2 || !isPayRateType(payRateType) || !Number.isFinite(rateAmount) || rateAmount < 0) {
      return { ok: false, reply: 'Perubahan karyawan tidak valid.' };
    }
    const updated = await prisma.employee.update({ where: { id: row.id }, data: { name, payRateType, rateAmount, ...(action.status ? { status: action.status } : {}) } });
    return { ok: true, reply: `Karyawan ${updated.name} diperbarui ✅`, resourceId: updated.id };
  }
  if (action.kind === 'delete_employee') {
    const row = await prisma.employee.findFirst({ where: { id: action.employeeId, companyId: actor.companyId }, include: { _count: { select: { payrollItems: true } } } });
    if (!row) return { ok: false, reply: 'Karyawan tidak ditemukan.' };
    if (row._count.payrollItems) {
      await prisma.employee.update({ where: { id: row.id }, data: { status: 'INACTIVE' } });
      return { ok: true, reply: `${row.name} dinonaktifkan karena memiliki riwayat gaji ✅`, resourceId: row.id };
    }
    await prisma.employee.delete({ where: { id: row.id } });
    return { ok: true, reply: `Karyawan ${row.name} dihapus ✅`, resourceId: row.id };
  }
  if (action.kind === 'upsert_attendance') {
    const employee = await prisma.employee.findFirst({ where: { id: action.employeeId, companyId: actor.companyId } });
    if (!employee || !isAttendanceStatus(action.status)) return { ok: false, reply: 'Karyawan atau status absensi tidak valid.' };
    const date = toUtcDateOnly(action.date);
    const row = await prisma.attendanceRecord.upsert({
      where: { employeeId_date: { employeeId: employee.id, date } },
      create: { companyId: actor.companyId, employeeId: employee.id, date, status: action.status, hoursWorked: action.hoursWorked ?? null },
      update: { status: action.status, hoursWorked: action.hoursWorked ?? null },
    });
    return { ok: true, reply: `Absensi ${employee.name} ${attendanceStatusLabel(action.status)} pada ${action.date} tersimpan ✅`, resourceId: row.id };
  }
  if (action.kind === 'clear_attendance') {
    const result = await prisma.attendanceRecord.deleteMany({ where: { companyId: actor.companyId, employeeId: action.employeeId, date: toUtcDateOnly(action.date) } });
    return result.count
      ? { ok: true, reply: `Absensi ${action.employeeName} pada ${action.date} dihapus ✅`, resourceId: action.employeeId }
      : { ok: false, reply: 'Catatan absensi tidak ditemukan.' };
  }
  if (action.kind === 'create_payroll_run') {
    if (await prisma.payrollRun.findUnique({ where: { companyId_period: { companyId: actor.companyId, period: action.period } } })) {
      return { ok: false, reply: `Payroll ${action.period} sudah ada.` };
    }
    const { start, end } = periodDateRange(action.period);
    const [employees, attendance] = await Promise.all([
      prisma.employee.findMany({ where: { companyId: actor.companyId, status: 'ACTIVE' }, orderBy: { name: 'asc' } }),
      prisma.attendanceRecord.findMany({ where: { companyId: actor.companyId, date: { gte: start, lt: end } } }),
    ]);
    if (!employees.length) return { ok: false, reply: 'Belum ada karyawan aktif.' };
    const byEmployee = new Map<string, typeof attendance>();
    for (const row of attendance) byEmployee.set(row.employeeId, [...(byEmployee.get(row.employeeId) || []), row]);
    const run = await prisma.$transaction(async (db) => {
      const created = await db.payrollRun.create({ data: { companyId: actor.companyId, period: action.period, payDate: new Date(action.payDate), status: 'DRAFT', createdById: actor.userId } });
      for (const employee of employees) {
        const payRateType = isPayRateType(employee.payRateType) ? employee.payRateType : ('MONTHLY' as PayRateType);
        const calc = calculatePayrollAmounts({
          payRateType,
          rateAmount: employee.rateAmount,
          defaultHoursPerDay: employee.defaultHoursPerDay,
          period: action.period,
          attendance: (byEmployee.get(employee.id) || []).map((row) => ({ date: row.date, status: row.status as AttendanceStatus, hoursWorked: row.hoursWorked })),
          dailyTransportAllowance: employee.dailyTransportAllowance,
          dailyMealAllowance: employee.dailyMealAllowance,
        });
        await db.payrollItem.create({
          data: {
            payrollRunId: created.id, employeeId: employee.id, companyId: actor.companyId,
            payRateType, rateAmount: employee.rateAmount, attendanceDays: calc.attendanceDays,
            absentDays: calc.absentDays, hoursWorked: calc.hoursWorked, earnedAmount: calc.earnedAmount,
            grossAmount: calc.grossAmount, deductionTotal: calc.deductionTotal, netAmount: calc.netAmount,
            lines: { create: calc.lines },
          },
        });
      }
      return created;
    });
    return { ok: true, reply: `Payroll ${run.period} dibuat untuk ${employees.length} karyawan ✅`, resourceId: run.id };
  }
  if (action.kind === 'pay_payroll_run') {
    const run = await prisma.payrollRun.findFirst({
      where: { id: action.payrollRunId, companyId: actor.companyId },
      include: { items: { include: { employee: true } } },
    });
    if (!run || run.status !== 'DRAFT') return { ok: false, reply: 'Payroll bukan draft atau tidak ditemukan.' };
    const payable = run.items.filter((item) => item.netAmount > 0);
    if (!payable.length) return { ok: false, reply: 'Tidak ada gaji netto yang dapat dibayar.' };
    const [account, accountLock, plan, txCount] = await Promise.all([
      prisma.account.findFirst({ where: { id: action.accountId, companyId: actor.companyId } }),
      requireAccountWritable(actor.companyId, action.accountId),
      getEffectivePlanForCompany(actor.companyId),
      countMonthlyTransactions(actor.companyId),
    ]);
    if (!account) return { ok: false, reply: 'Rekening tidak valid.' };
    if (accountLock) return { ok: false, reply: accountLock.message };
    const limit = (await getConfiguredPlanLimits(plan)).transactionsPerMonth;
    if (limit !== null && txCount + payable.length > limit) {
      return { ok: false, reply: `Butuh ${payable.length} transaksi gaji, sisa kuota ${Math.max(0, limit - txCount)}.` };
    }
    const pocket = await resolvePayrollPocket(prisma, { companyId: actor.companyId, accountId: account.id });
    if (!pocket.ok) return { ok: false, reply: pocket.error };
    const categoryId = await ensurePayrollExpenseCategory(actor.companyId);
    await prisma.$transaction(async (db) => {
      for (const item of payable) {
        const tx = await createPayrollExpenseTransaction(db, {
          companyId: actor.companyId, userId: actor.userId, employeeName: item.employee.name,
          period: run.period, amount: item.netAmount, payDate: new Date(action.payDate),
          accountId: account.id, allocationCategoryId: pocket.allocationCategoryId, categoryId,
        });
        await db.payrollItem.update({ where: { id: item.id }, data: { transactionId: tx.id } });
      }
      await db.payrollRun.update({ where: { id: run.id }, data: { status: 'PAID', payDate: new Date(action.payDate), accountId: account.id, allocationCategoryId: pocket.allocationCategoryId } });
    });
    return { ok: true, reply: `Payroll ${run.period} dibayar dari ${account.name} ✅`, resourceId: run.id };
  }
  if (action.kind === 'delete_payroll_run') {
    const run = await prisma.payrollRun.findFirst({ where: { id: action.payrollRunId, companyId: actor.companyId }, include: { items: true } });
    if (!run || run.status === 'CANCELED') return { ok: false, reply: 'Payroll tidak ditemukan atau sudah dibatalkan.' };
    if (run.status === 'PAID') {
      await prisma.$transaction(async (db) => {
        for (const item of run.items) {
          if (!item.transactionId) continue;
          await removeLedgerForTransaction(db, item.transactionId);
          await db.payrollItem.update({ where: { id: item.id }, data: { transactionId: null } });
          await db.transaction.deleteMany({ where: { id: item.transactionId, companyId: actor.companyId } });
        }
        await db.payrollRun.update({ where: { id: run.id }, data: { status: 'CANCELED', accountId: null, allocationCategoryId: null } });
      });
      return { ok: true, reply: `Payroll ${run.period} dibatalkan dan transaksi gaji dibalik ✅`, resourceId: run.id };
    }
    await prisma.payrollRun.delete({ where: { id: run.id } });
    return { ok: true, reply: `Draft payroll ${run.period} dihapus ✅`, resourceId: run.id };
  }
  return { ok: false, reply: 'Aksi payroll tidak dikenali.' };
}

export function payrollResource(action: FinanceAction) {
  if (action.kind.includes('employee')) return 'employee';
  if (action.kind.includes('attendance')) return 'attendance';
  if (action.kind.includes('payroll')) return 'payroll';
  return 'report';
}
