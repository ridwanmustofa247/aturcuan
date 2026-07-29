import { NextResponse } from 'next/server';
import { getSubscriptionUsage } from '@/lib/subscription/enforce';
import { PLAN_LIMITS, PLAN_LABELS } from '@/lib/subscription/plans';
import { getTrialDaysRemaining, canStartTrial } from '@/lib/subscription/trial';
import { isXenditConfigured } from '@/lib/billing/xendit';
import { requireCompanyAccess } from '@/lib/api-auth';
import { getActivePlanPrices } from '@/lib/plan-pricing';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId, role } = authResult.auth;

    const { subscription, effectivePlan, usage, overLimit, hasOverLimit } =
      await getSubscriptionUsage(companyId);
    const limits = PLAN_LIMITS[effectivePlan];
    const trialDaysRemaining = getTrialDaysRemaining(subscription);
    const activePrices = await getActivePlanPrices();
    const prices = {
      BASIC: activePrices.BASIC.monthlyAmount,
      PRO: activePrices.PRO.monthlyAmount,
      BUSINESS: activePrices.BUSINESS.monthlyAmount,
    };
    const pricesYearly = {
      BASIC: activePrices.BASIC.yearlyAmount,
      PRO: activePrices.PRO.yearlyAmount,
      BUSINESS: activePrices.BUSINESS.yearlyAmount,
    };

    return NextResponse.json({
      subscription,
      effectivePlan,
      planLabel: PLAN_LABELS[effectivePlan],
      usage,
      limits,
      prices,
      pricesYearly,
      trialDaysRemaining,
      canStartTrial: canStartTrial(subscription),
      xenditConfigured: isXenditConfigured(),
      role,
      overLimit,
      hasOverLimit,
    });
  } catch (error) {
    console.error('GET /api/billing', error);
    return NextResponse.json({ error: 'Gagal memuat data billing' }, { status: 500 });
  }
}
