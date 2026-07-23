import { NextResponse } from 'next/server';
import { expireTrialsNow } from '@/lib/subscription/service';
import { timingSafeEqualString } from '@/lib/security-tokens';

export async function POST(req: Request) {
  const secret = req.headers.get('x-cron-secret') || '';
  const expected = process.env.CRON_SECRET || '';
  if (!expected || !timingSafeEqualString(secret, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const expired = await expireTrialsNow();
  return NextResponse.json({ ok: true, expired });
}

export async function GET(req: Request) {
  return POST(req);
}
