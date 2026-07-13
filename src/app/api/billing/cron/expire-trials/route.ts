import { NextResponse } from 'next/server';
import { expireTrialsNow } from '@/lib/subscription/service';

export async function POST(req: Request) {
  const secret = req.headers.get('x-cron-secret');
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const expired = await expireTrialsNow();
  return NextResponse.json({ ok: true, expired });
}

export async function GET(req: Request) {
  return POST(req);
}
