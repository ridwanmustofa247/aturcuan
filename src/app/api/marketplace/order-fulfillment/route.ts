import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { requireMarketplaceAccess } from '@/lib/marketplace/access';
import { summarizeFulfillmentOrders } from '@/lib/marketplace/order-fulfillment';
import { parseMarketplacePlatform } from '@/lib/marketplace/providers';
import { prisma } from '@/lib/prisma';

const FULFILLMENT_STATUSES = [
  'AWAITING_SHIPMENT',
  'AWAITING_COLLECTION',
  'READY_TO_SHIP',
];

export async function GET(request: Request) {
  const authResult = await requireMarketplaceAccess();
  if (!authResult.ok) return authResult.response;

  const user = await prisma.user.findUnique({
    where: { id: authResult.auth.userId },
    select: { isSuperAdmin: true },
  });
  if (!user?.isSuperAdmin) {
    return NextResponse.json(
      { error: 'Rekap kiriman hanya tersedia untuk super admin' },
      { status: 403 }
    );
  }

  const query = new URL(request.url).searchParams;
  const platformValue = query.get('platform');
  const platform = platformValue ? parseMarketplacePlatform(platformValue) : undefined;
  const from = query.get('from') ? new Date(query.get('from')!) : null;
  const to = query.get('to') ? new Date(query.get('to')!) : null;

  if (
    !from ||
    !to ||
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    from.getTime() > to.getTime()
  ) {
    return NextResponse.json({ error: 'Tanggal rekap tidak valid' }, { status: 400 });
  }

  const where: Prisma.MarketplaceOrderWhereInput = {
    companyId: authResult.auth.companyId,
    ...(platform ? { connection: { platform } } : {}),
    orderedAt: { gte: from, lte: to },
    status: { in: FULFILLMENT_STATUSES },
  };

  const orders = await prisma.marketplaceOrder.findMany({
    where,
    select: {
      id: true,
      items: {
        select: {
          name: true,
          externalSku: true,
          quantity: true,
        },
      },
    },
    orderBy: { orderedAt: 'asc' },
  });

  const summary = summarizeFulfillmentOrders(
    orders.map((order) => ({
      items: order.items.map((item) => ({
        name: item.name,
        externalSku: item.externalSku,
        quantity: Number(item.quantity),
      })),
    }))
  );

  return NextResponse.json({
    ...summary,
    from: from.toISOString(),
    to: to.toISOString(),
    statuses: FULFILLMENT_STATUSES,
  });
}
