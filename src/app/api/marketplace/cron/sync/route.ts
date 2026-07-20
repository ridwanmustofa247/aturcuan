import { NextResponse } from 'next/server';
import { syncAllMarketplaceConnections } from '@/lib/marketplace/sync';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const secret = request.headers.get('x-cron-secret');
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const results = await syncAllMarketplaceConnections();
  return NextResponse.json({ ok: true, results });
}

export async function GET(request: Request) {
  return POST(request);
}
