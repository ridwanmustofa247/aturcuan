import { NextResponse } from 'next/server';
import { endOfMonth, startOfMonth } from 'date-fns';
import { requireMarketplaceAccess } from '@/lib/marketplace/access';
import { getMarketplaceOverview } from '@/lib/marketplace/analytics/query';
import { parseMarketplacePlatform } from '@/lib/marketplace/providers';
import { getCachedCompanyView } from '@/lib/cache/company-view-cache';

function parseDate(value: string | null, fallback: Date) {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

export async function GET(request: Request) {
  const authResult = await requireMarketplaceAccess();
  if (!authResult.ok) return authResult.response;
  const query = new URL(request.url).searchParams;
  const now = new Date();
  const platformValue = query.get('platform');
  const parsedPlatform = platformValue ? parseMarketplacePlatform(platformValue) : null;
  if (platformValue && !parsedPlatform) {
    return NextResponse.json({ error: 'Platform tidak valid' }, { status: 400 });
  }
  const from = parseDate(query.get('from'), startOfMonth(now));
  const to = parseDate(query.get('to'), endOfMonth(now));
  const connectionId = query.get('connectionId') || undefined;
  const data = await getCachedCompanyView(
    {
      companyId: authResult.auth.companyId,
      resource: 'marketplace-overview',
      params: {
        from: from.toISOString(),
        to: to.toISOString(),
        platform: parsedPlatform ?? null,
        connectionId: connectionId ?? null,
      },
      dependencies: ['marketplace-data'],
    },
    () =>
      getMarketplaceOverview({
        companyId: authResult.auth.companyId,
        from,
        to,
        platform: parsedPlatform ?? undefined,
        connectionId,
      })
  );
  return NextResponse.json(data);
}
