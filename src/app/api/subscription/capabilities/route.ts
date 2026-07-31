import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { getConfiguredPlanLimits } from '@/lib/subscription/plan-entitlements';
import { getEffectivePlanForCompany } from '@/lib/subscription/service';
import { getCachedCompanyView } from '@/lib/cache/company-view-cache';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const capabilities = await getCachedCompanyView(
      {
        companyId,
        resource: 'capabilities',
        dependencies: ['company-subscription', 'global-plan-config'],
      },
      async () => {
        const effectivePlan = await getEffectivePlanForCompany(companyId);
        const limits = await getConfiguredPlanLimits(effectivePlan);
        return { effectivePlan, limits };
      }
    );
    return NextResponse.json(capabilities);
  } catch (error) {
    console.error('GET /api/subscription/capabilities', error);
    return NextResponse.json(
      { error: 'Gagal memuat akses plan', code: 'PLAN_CAPABILITIES_FAILED' },
      { status: 500 }
    );
  }
}
