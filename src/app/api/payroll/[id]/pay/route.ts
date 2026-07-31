import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import {
  countMonthlyTransactions,
  getEffectivePlanForCompany,
} from '@/lib/subscription/service';
import { getConfiguredPlanLimits } from '@/lib/subscription/plan-entitlements';
import {
  createPayrollExpenseTransaction,
  ensurePayrollExpenseCategory,
  payrollRunInclude,
  resolvePayrollPocket,
  serializePayrollRun,
} from '@/lib/payroll-server';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;
    const run = await prisma.payrollRun.findFirst({
      where: { id, companyId },
      include: {
        items: { include: { employee: true, lines: true } },
      },
    });
    if (!run) {
      return NextResponse.json({ error: 'Gajian tidak ditemukan' }, { status: 404 });
    }
    if (run.status !== 'DRAFT') {
      return NextResponse.json({ error: 'Gajian ini sudah diproses' }, { status: 400 });
    }
    if (run.items.length === 0) {
      return NextResponse.json({ error: 'Tidak ada item gaji' }, { status: 400 });
    }

    const payableItems = run.items.filter((i) => i.netAmount > 0);
    if (payableItems.length === 0) {
      return NextResponse.json(
        { error: 'Semua netto 0 — tidak ada yang dibayar' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const accountId = typeof body.accountId === 'string' ? body.accountId : '';
    const allocationCategoryId =
      typeof body.allocationCategoryId === 'string' ? body.allocationCategoryId : null;
    const payDate = body.payDate ? new Date(body.payDate) : run.payDate;

    if (!accountId) {
      return NextResponse.json({ error: 'Rekening sumber wajib dipilih' }, { status: 400 });
    }
    if (Number.isNaN(payDate.getTime())) {
      return NextResponse.json({ error: 'Tanggal bayar tidak valid' }, { status: 400 });
    }

    const account = await prisma.account.findFirst({ where: { id: accountId, companyId } });
    if (!account) {
      return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
    }

    const pocketResult = await resolvePayrollPocket(prisma, {
      companyId,
      accountId,
      allocationCategoryId,
    });
    if (!pocketResult.ok) {
      return NextResponse.json({ error: pocketResult.error }, { status: 400 });
    }

    const plan = await getEffectivePlanForCompany(companyId);
    const txCount = await countMonthlyTransactions(companyId);
    const limit = (await getConfiguredPlanLimits(plan)).transactionsPerMonth;
    if (limit !== null && txCount + payableItems.length > limit) {
      return subscriptionError({
        code: 'TRANSACTION_LIMIT',
        message: `Butuh ${payableItems.length} transaksi gaji, sisa kuota bulan ini ${Math.max(0, limit - txCount)}. Upgrade ke Pro untuk unlimited.`,
        upgradePlan: 'PRO',
      });
    }
    if (limit !== null && txCount >= limit) {
      return subscriptionError({
        code: 'TRANSACTION_LIMIT',
        message: `Kuota transaksi bulan ini (${txCount}) sudah penuh. Upgrade ke Pro untuk transaksi unlimited.`,
        upgradePlan: 'PRO',
      });
    }

    const categoryId = await ensurePayrollExpenseCategory(companyId);

    const updated = await prisma.$transaction(async (db) => {
      for (const item of payableItems) {
        const tx = await createPayrollExpenseTransaction(db, {
          companyId,
          userId,
          employeeName: item.employee.name,
          period: run.period,
          amount: item.netAmount,
          payDate,
          accountId,
          allocationCategoryId: pocketResult.allocationCategoryId,
          categoryId,
        });
        await db.payrollItem.update({
          where: { id: item.id },
          data: { transactionId: tx.id },
        });
      }

      await db.payrollRun.update({
        where: { id },
        data: {
          status: 'PAID',
          payDate,
          accountId,
          allocationCategoryId: pocketResult.allocationCategoryId,
        },
      });

      return db.payrollRun.findUniqueOrThrow({
        where: { id },
        include: payrollRunInclude,
      });
    });

    await invalidateCompanyDependencies(companyId, ['company-data', 'payroll-data']);
    return NextResponse.json(serializePayrollRun(updated));
  } catch (error) {
    console.error('POST /api/payroll/[id]/pay', error);
    const message = error instanceof Error ? error.message : 'Gagal membayar gaji';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
