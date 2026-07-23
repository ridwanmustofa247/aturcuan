import { NextResponse } from 'next/server';
import { syncAllMarketplaceConnections } from '@/lib/marketplace/sync';
import { timingSafeEqualString } from '@/lib/security-tokens';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const secret = request.headers.get('x-cron-secret') || '';
  const expected = process.env.CRON_SECRET || '';
  if (!expected || !timingSafeEqualString(secret, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const results = await syncAllMarketplaceConnections();
  return NextResponse.json({ ok: true, results });
}

export async function GET(request: Request) {
  return POST(request);
}
