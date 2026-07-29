import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { timingSafeEqualString } from '@/lib/security-tokens';
import { reconcileStorePurchase } from '@/lib/billing/store';

async function reconcile(req: Request) {
  const secret = req.headers.get('x-cron-secret') || '';
  const expected = process.env.CRON_SECRET || '';
  if (!expected || !timingSafeEqualString(secret, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const entitlements = await prisma.billingEntitlement.findMany({
    where: { source: { in: ['APPLE_APP_STORE', 'GOOGLE_PLAY'] } },
    select: { id: true },
    orderBy: { updatedAt: 'asc' },
    take: 250,
  });
  const results = await Promise.allSettled(entitlements.map(({ id }) => reconcileStorePurchase(id)));
  const failed = results.filter((result) => result.status === 'rejected').length;
  return NextResponse.json({ ok: true, checked: results.length, failed });
}

export async function POST(req: Request) {
  return reconcile(req);
}

export async function GET(req: Request) {
  return reconcile(req);
}
