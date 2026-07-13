import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getSubscriptionUsage } from '@/lib/subscription/enforce';
import { PLAN_LIMITS, PLAN_LABELS } from '@/lib/subscription/plans';
import { getTrialDaysRemaining, canStartTrial } from '@/lib/subscription/trial';
import { PLAN_PRICES_IDR } from '@/lib/subscription/types';
import { isMidtransConfigured } from '@/lib/billing/midtrans';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const companyId = (session.user as any).companyId;
    const { subscription, effectivePlan, usage } = await getSubscriptionUsage(companyId);
    const limits = PLAN_LIMITS[effectivePlan];
    const trialDaysRemaining = getTrialDaysRemaining(subscription);

    return NextResponse.json({
      subscription,
      effectivePlan,
      planLabel: PLAN_LABELS[effectivePlan],
      usage,
      limits,
      prices: PLAN_PRICES_IDR,
      trialDaysRemaining,
      canStartTrial: canStartTrial(subscription),
      midtransConfigured: isMidtransConfigured(),
      role: (session.user as any).role,
    });
  } catch (error) {
    console.error('GET /api/billing', error);
    return NextResponse.json({ error: 'Gagal memuat data billing' }, { status: 500 });
  }
}
