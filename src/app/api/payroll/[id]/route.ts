import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import {
  finalizePayrollAmounts,
  type PayrollLineKind,
} from '@/lib/payroll';
import {
  PayrollActionError,
  deletePayrollRunAtomically,
  payrollRunInclude,
  serializePayrollRun,
  updateDraftPayrollRunAtomically,
} from '@/lib/payroll-server';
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
    const body = await req.json();

    const refreshed = await updateDraftPayrollRunAtomically(
      { id, companyId },
      async (db) => {
        if (body.payDate) {
          const payDate = new Date(body.payDate);
          if (Number.isNaN(payDate.getTime())) {
            throw new PayrollActionError('Tanggal bayar tidak valid', 400, 'INVALID_PAY_DATE');
          }
          await db.payrollRun.updateMany({
            where: { id, companyId, status: 'EDITING' },
            data: { payDate },
          });
        }

        const items = Array.isArray(body.items) ? body.items : null;
        if (!items) return;

        for (const item of items) {
          const itemId = typeof item.id === 'string' ? item.id : '';
          const existing = await db.payrollItem.findFirst({
            where: { id: itemId, payrollRunId: id, companyId },
          });
          if (!existing) {
            throw new PayrollActionError('Item gaji tidak valid', 400, 'INVALID_PAYROLL_ITEM');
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
            throw new PayrollActionError(
              'Angka item gaji tidak valid',
              400,
              'INVALID_PAYROLL_ITEM'
            );
          }

          let linesInput = Array.isArray(item.lines) ? item.lines : null;
          if (!linesInput) {
            linesInput = await db.payrollLine.findMany({
              where: { payrollItemId: itemId },
            });
          }

          type LineRow = { kind: PayrollLineKind; name: string; amount: number };
          const lines: LineRow[] = (
            linesInput as { kind?: string; name?: string; amount?: number }[]
          ).map((line) => {
            const kind: PayrollLineKind =
              line.kind === 'ALLOWANCE' ? 'ALLOWANCE' : 'DEDUCTION';
            const name = typeof line.name === 'string' ? line.name.trim() : '';
            const amount = Number(line.amount);
            return { kind, name, amount };
          });

          if (lines.some((line) => !line.name || !Number.isFinite(line.amount) || line.amount < 0)) {
            throw new PayrollActionError(
              'Baris tunjangan/potongan tidak valid',
              400,
              'INVALID_PAYROLL_LINE'
            );
          }

          const calc = finalizePayrollAmounts({
            attendanceDays,
            absentDays,
            hoursWorked,
            earnedAmount,
            lines,
          });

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
                create: calc.lines.map((line) => ({
                  kind: line.kind,
                  name: line.name,
                  amount: line.amount,
                })),
              },
            },
          });
        }
      }
    );
    await invalidateCompanyDependencies(companyId, ['payroll-data']);
    return NextResponse.json(serializePayrollRun(refreshed));
  } catch (error) {
    if (error instanceof PayrollActionError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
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
    const result = await deletePayrollRunAtomically({ id, companyId });
    await invalidateCompanyDependencies(companyId, ['company-data', 'payroll-data']);
    return NextResponse.json({
      ok: true,
      ...(result.kind === 'canceled' ? { status: 'CANCELED' } : {}),
    });
  } catch (error) {
    if (error instanceof PayrollActionError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('DELETE /api/payroll/[id]', error);
    return NextResponse.json({ error: 'Gagal menghapus gajian' }, { status: 500 });
  }
}
