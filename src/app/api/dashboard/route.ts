import { NextRequest, NextResponse } from 'next/server';
import { getCompanyDashboardData } from '@/lib/dashboard-data';
import { parseDashboardPeriodFromSearchParams } from '@/lib/dashboard-period';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { requireCompanyAccess } from '@/lib/api-auth';
import { getCachedCompanyView } from '@/lib/cache/company-view-cache';

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const periodInput = parseDashboardPeriodFromSearchParams(request.nextUrl.searchParams);

    if (periodInput.preset === 'custom') {
      const customViolation = await requireFeature(companyId, 'custom_dashboard_period');
      if (customViolation) return subscriptionError(customViolation);
    }

    const data = await getCachedCompanyView(
      {
        companyId,
        resource: 'dashboard',
        params: periodInput,
        dependencies: [
          'company-data',
          'company-subscription',
          'global-plan-config',
        ],
      },
      () =>
        getCompanyDashboardData(companyId, periodInput, {
          includeTrend: false,
        })
    );

    return NextResponse.json(data);
  } catch (error) {
    console.error('Dashboard API Error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
