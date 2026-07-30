import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyCronRequest } from '@/lib/cron-auth';
import { reconcileStorePurchase } from '@/lib/billing/store';

async function reconcile(req: Request) {
  if (!verifyCronRequest(req)) {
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
