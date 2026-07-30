import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { getAllocationHistory } from '@/lib/allocation-history';
import { computeAllocationInsights } from '@/lib/allocation-insights';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { searchParams } = new URL(req.url);
    const limit = Number(searchParams.get('limit') || 100);

    const [history, insights] = await Promise.all([
      getAllocationHistory(companyId, limit),
      computeAllocationInsights(companyId),
    ]);

    return NextResponse.json({
      ...history,
      summary: {
        ...history.totals,
        pending: insights.recommendations.reduce(
          (sum, recommendation) => sum + recommendation.amount,
          0
        ),
        pendingCount: insights.recommendations.length,
      },
    });
  } catch (error) {
    console.error('Allocation history API error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
