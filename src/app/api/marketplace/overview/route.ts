import { NextResponse } from 'next/server';
import { endOfMonth, startOfMonth } from 'date-fns';
import { requireMarketplacePreviewAccess } from '@/lib/marketplace/access';
import { getMarketplaceOverview } from '@/lib/marketplace/analytics/query';
import { parseMarketplacePlatform } from '@/lib/marketplace/providers';

function parseDate(value: string | null, fallback: Date) {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

export async function GET(request: Request) {
  const authResult = await requireMarketplacePreviewAccess();
  if (!authResult.ok) return authResult.response;
  const query = new URL(request.url).searchParams;
  const now = new Date();
  const platformValue = query.get('platform');
  const parsedPlatform = platformValue ? parseMarketplacePlatform(platformValue) : null;
  if (platformValue && !parsedPlatform) {
    return NextResponse.json({ error: 'Platform tidak valid' }, { status: 400 });
  }
  const data = await getMarketplaceOverview({
    companyId: authResult.auth.companyId,
    from: parseDate(query.get('from'), startOfMonth(now)),
    to: parseDate(query.get('to'), endOfMonth(now)),
    platform: parsedPlatform ?? undefined,
    connectionId: query.get('connectionId') || undefined,
  });
  return NextResponse.json(data);
}
