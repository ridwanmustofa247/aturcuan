import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import {
  finalizePayrollAmounts,
  type PayrollLineKind,
} from '@/lib/payroll';
import {
  payrollRunInclude,
  serializePayrollRun,
} from '@/lib/payroll-server';
import { removeLedgerForTransaction } from '@/lib/allocation-pockets';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;
    const run = await prisma.payrollRun.findFirst({
      where: { id, companyId },
      include: payrollRunInclude,
    });
    if (!run) {
      return NextResponse.json({ error: 'Gajian tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json(serializePayrollRun(run));
  } catch (error) {
    console.error('GET /api/payroll/[id]', error);
    return NextResponse.json({ error: 'Gagal memuat detail gajian' }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;
    const run = await prisma.payrollRun.findFirst({ where: { id, companyId } });
    if (!run) {
      return NextResponse.json({ error: 'Gajian tidak ditemukan' }, { status: 404 });
    }
    if (run.status !== 'DRAFT') {
      return NextResponse.json({ error: 'Hanya draft yang bisa diedit' }, { status: 400 });
    }

    const body = await req.json();

    if (body.payDate) {
      const payDate = new Date(body.payDate);
      if (Number.isNaN(payDate.getTime())) {
        return NextResponse.json({ error: 'Tanggal bayar tidak valid' }, { status: 400 });
      }
      await prisma.payrollRun.update({ where: { id }, data: { payDate } });
    }

    const items = Array.isArray(body.items) ? body.items : null;
    if (items) {
      for (const item of items) {
        const itemId = typeof item.id === 'string' ? item.id : '';
        const existing = await prisma.payrollItem.findFirst({
          where: { id: itemId, payrollRunId: id, companyId },
        });
        if (!existing) {
          return NextResponse.json({ error: 'Item gaji tidak valid' }, { status: 400 });
        }

        const earnedAmount =
          item.earnedAmount !== undefined ? Number(item.earnedAmount) : existing.earnedAmount;
        const attendanceDays =
          item.attendanceDays !== undefined
            ? Number(item.attendanceDays)
            : existing.attendanceDays;
        const absentDays =
          item.absentDays !== undefined ? Number(item.absentDays) : existing.absentDays;
        const hoursWorked =
          item.hoursWorked !== undefined ? Number(item.hoursWorked) : existing.hoursWorked;

        if (![earnedAmount, attendanceDays, absentDays, hoursWorked].every(Number.isFinite)) {
          return NextResponse.json({ error: 'Angka item gaji tidak valid' }, { status: 400 });
        }

        let linesInput = Array.isArray(item.lines) ? item.lines : null;
        if (!linesInput) {
          const currentLines = await prisma.payrollLine.findMany({
            where: { payrollItemId: itemId },
          });
          linesInput = currentLines;
        }

        type LineRow = { kind: PayrollLineKind; name: string; amount: number };
        const lines: LineRow[] = (linesInput as { kind?: string; name?: string; amount?: number }[]).map(
          (l) => {
            const kind: PayrollLineKind = l.kind === 'ALLOWANCE' ? 'ALLOWANCE' : 'DEDUCTION';
            const name = typeof l.name === 'string' ? l.name.trim() : '';
            const amount = Number(l.amount);
            return { kind, name, amount };
          }
        );

        if (lines.some((l) => !l.name || !Number.isFinite(l.amount) || l.amount < 0)) {
          return NextResponse.json(
            { error: 'Baris tunjangan/potongan tidak valid' },
            { status: 400 }
          );
        }

        const calc = finalizePayrollAmounts({
          attendanceDays,
          absentDays,
          hoursWorked,
          earnedAmount,
          lines,
        });

        await prisma.$transaction(async (db) => {
          await db.payrollLine.deleteMany({ where: { payrollItemId: itemId } });
          await db.payrollItem.update({
            where: { id: itemId },
            data: {
              attendanceDays: calc.attendanceDays,
              absentDays: calc.absentDays,
              hoursWorked: calc.hoursWorked,
              earnedAmount: calc.earnedAmount,
              grossAmount: calc.grossAmount,
              deductionTotal: calc.deductionTotal,
              netAmount: calc.netAmount,
              lines: {
                create: calc.lines.map((l) => ({
                  kind: l.kind,
                  name: l.name,
                  amount: l.amount,
                })),
              },
            },
          });
        });
      }
    }

    const refreshed = await prisma.payrollRun.findUniqueOrThrow({
      where: { id },
      include: payrollRunInclude,
    });
    await invalidateCompanyDependencies(companyId, ['payroll-data']);
    return NextResponse.json(serializePayrollRun(refreshed));
  } catch (error) {
    console.error('PUT /api/payroll/[id]', error);
    return NextResponse.json({ error: 'Gagal memperbarui gajian' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;
    const run = await prisma.payrollRun.findFirst({
      where: { id, companyId },
      include: { items: true },
    });
    if (!run) {
      return NextResponse.json({ error: 'Gajian tidak ditemukan' }, { status: 404 });
    }

    if (run.status === 'PAID') {
      await prisma.$transaction(async (db) => {
        for (const item of run.items) {
          if (item.transactionId) {
            await removeLedgerForTransaction(db, item.transactionId);
            await db.payrollItem.update({
              where: { id: item.id },
              data: { transactionId: null },
            });
            await db.transaction.delete({ where: { id: item.transactionId } }).catch(() => null);
          }
        }
        await db.payrollRun.update({
          where: { id },
          data: { status: 'CANCELED', accountId: null, allocationCategoryId: null },
        });
      });
      await invalidateCompanyDependencies(companyId, ['company-data', 'payroll-data']);
      return NextResponse.json({ ok: true, status: 'CANCELED' });
    }

    await prisma.payrollRun.delete({ where: { id } });
    await invalidateCompanyDependencies(companyId, ['company-data', 'payroll-data']);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/payroll/[id]', error);
    return NextResponse.json({ error: 'Gagal menghapus gajian' }, { status: 500 });
  }
}
