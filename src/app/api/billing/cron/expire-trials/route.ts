import { NextResponse } from 'next/server';
import { expireTrialsNow } from '@/lib/subscription/service';
import { verifyCronRequest } from '@/lib/cron-auth';

export async function POST(req: Request) {
  if (!verifyCronRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const expired = await expireTrialsNow();
  return NextResponse.json({ ok: true, expired });
}
