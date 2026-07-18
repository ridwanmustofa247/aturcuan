import { NextResponse } from 'next/server';
import { getSubscriptionUsage } from '@/lib/subscription/enforce';
import { PLAN_LIMITS, PLAN_LABELS } from '@/lib/subscription/plans';
import { getTrialDaysRemaining, canStartTrial } from '@/lib/subscription/trial';
import { PLAN_PRICES_IDR, PLAN_PRICES_YEARLY_IDR } from '@/lib/subscription/types';
import { isMidtransConfigured } from '@/lib/billing/midtrans';
import { requireCompanyAccess } from '@/lib/api-auth';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId, role } = authResult.auth;

    const { subscription, effectivePlan, usage, overLimit, hasOverLimit } =
      await getSubscriptionUsage(companyId);
    const limits = PLAN_LIMITS[effectivePlan];
    const trialDaysRemaining = getTrialDaysRemaining(subscription);

    return NextResponse.json({
      subscription,
      effectivePlan,
      planLabel: PLAN_LABELS[effectivePlan],
      usage,
      limits,
      prices: PLAN_PRICES_IDR,
      pricesYearly: PLAN_PRICES_YEARLY_IDR,
      trialDaysRemaining,
      canStartTrial: canStartTrial(subscription),
      midtransConfigured: isMidtransConfigured(),
      role,
      overLimit,
      hasOverLimit,
    });
  } catch (error) {
    console.error('GET /api/billing', error);
    return NextResponse.json({ error: 'Gagal memuat data billing' }, { status: 500 });
  }
}
