import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { requireAccountWritable } from '@/lib/subscription/resource-lock';
import { getEffectivePlanForCompany } from '@/lib/subscription/service';
import { getConfiguredPlanLimits } from '@/lib/subscription/plan-entitlements';
import {
  PayrollActionError,
  payPayrollRunAtomically,
  serializePayrollRun,
} from '@/lib/payroll-server';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;
    const body = await req.json();
    const accountId = typeof body.accountId === 'string' ? body.accountId : '';
    const allocationCategoryId =
      typeof body.allocationCategoryId === 'string'
        ? body.allocationCategoryId
        : null;
    const payDate = body.payDate ? new Date(body.payDate) : undefined;

    if (!accountId) {
      return NextResponse.json(
        { error: 'Rekening sumber wajib dipilih' },
        { status: 400 },
      );
    }
    if (payDate && Number.isNaN(payDate.getTime())) {
      return NextResponse.json(
        { error: 'Tanggal bayar tidak valid' },
        { status: 400 },
      );
    }
    const accountLock = await requireAccountWritable(companyId, accountId);
    if (accountLock) return subscriptionError(accountLock);

    const plan = await getEffectivePlanForCompany(companyId);
    const limit = (await getConfiguredPlanLimits(plan)).transactionsPerMonth;
    const result = await payPayrollRunAtomically({
      id,
      companyId,
      userId,
      accountId,
      allocationCategoryId,
      payDate,
      transactionLimit: limit,
    });

    await invalidateCompanyDependencies(companyId, [
      'company-data',
      'payroll-data',
    ]);
    return NextResponse.json(serializePayrollRun(result.run));
  } catch (error) {
    if (error instanceof PayrollActionError) {
      if (error.code === 'TRANSACTION_LIMIT') {
        return subscriptionError(
          { code: error.code, message: error.message, upgradePlan: 'PRO' },
          error.status,
        );
      }
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }
    console.error('POST /api/payroll/[id]/pay', error);
    const message =
      error instanceof Error ? error.message : 'Gagal membayar gaji';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
