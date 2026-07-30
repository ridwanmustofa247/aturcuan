import { NextResponse } from 'next/server';
import { getSubscriptionUsage } from '@/lib/subscription/enforce';
import { PLAN_LABELS } from '@/lib/subscription/plans';
import { getPlanEntitlements } from '@/lib/subscription/plan-entitlements';
import { getTrialDaysRemaining, canStartTrial } from '@/lib/subscription/trial';
import { isMidtransConfigured } from '@/lib/billing/midtrans';
import { requireCompanyAccess } from '@/lib/api-auth';
import { getActivePlanPrices } from '@/lib/plan-pricing';
import { getPlanPresentations } from '@/lib/plan-presentation';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId, role } = authResult.auth;

    const {
      subscription,
      effectivePlan,
      usage,
      planLimits: limits,
      overLimit,
      hasOverLimit,
    } =
      await getSubscriptionUsage(companyId);
    const trialDaysRemaining = getTrialDaysRemaining(subscription);
    const [activePrices, planPresentations, planEntitlements] = await Promise.all([
      getActivePlanPrices(),
      getPlanPresentations(),
      getPlanEntitlements(),
    ]);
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
      planLabel:
        planPresentations.find((presentation) => presentation.plan === effectivePlan)
          ?.displayName || PLAN_LABELS[effectivePlan],
      usage,
      limits,
      prices,
      pricesYearly,
      planPresentations,
      planEntitlements,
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
