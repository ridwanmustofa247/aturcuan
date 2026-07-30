import { NextResponse } from 'next/server';
import { syncAllMarketplaceConnections } from '@/lib/marketplace/sync';
import { verifyCronRequest } from '@/lib/cron-auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!verifyCronRequest(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const results = await syncAllMarketplaceConnections();
  return NextResponse.json({ ok: true, results });
}
