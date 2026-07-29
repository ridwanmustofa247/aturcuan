import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { timingSafeEqualString } from '@/lib/security-tokens';

export async function POST(req: Request) {
  const secret = req.headers.get('x-cron-secret') || '';
  const expected = process.env.CRON_SECRET || '';
  if (!expected || !timingSafeEqualString(secret, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const result = await prisma.adminAuditLog.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  return NextResponse.json({ ok: true, deleted: result.count });
}

export async function GET(req: Request) {
  return POST(req);
}
