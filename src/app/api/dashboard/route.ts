import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getCompanyDashboardData } from '@/lib/dashboard-data';
import { parseDashboardPeriodFromSearchParams } from '@/lib/dashboard-period';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const companyId = (session.user as any).companyId;
    const periodInput = parseDashboardPeriodFromSearchParams(request.nextUrl.searchParams);

    if (periodInput.preset === 'custom') {
      const customViolation = await requireFeature(companyId, 'custom_dashboard_period');
      if (customViolation) return subscriptionError(customViolation);
    }

    const data = await getCompanyDashboardData(companyId, periodInput);

    return NextResponse.json(data);
  } catch (error) {
    console.error('Dashboard API Error:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
