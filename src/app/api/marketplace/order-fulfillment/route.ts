import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { endOfDay, startOfDay, subDays } from 'date-fns';
import { requireMarketplaceAccess } from '@/lib/marketplace/access';
import { summarizeFulfillmentOrders } from '@/lib/marketplace/order-fulfillment';
import { parseMarketplacePlatform } from '@/lib/marketplace/providers';
import { prisma } from '@/lib/prisma';

const READY_TO_SHIP_STATUSES = ['AWAITING_SHIPMENT', 'READY_TO_SHIP'];
const AWAITING_COLLECTION_STATUSES = ['AWAITING_COLLECTION'];
const MAX_RANGE_DAYS = 366;

type FulfillmentStatusFilter = 'all' | 'ready_to_ship' | 'awaiting_collection';

function parseStatusFilter(value: string | null): FulfillmentStatusFilter {
  if (value === 'ready_to_ship' || value === 'awaiting_collection') return value;
  return 'all';
}

function statusesForFilter(filter: FulfillmentStatusFilter) {
  if (filter === 'ready_to_ship') return READY_TO_SHIP_STATUSES;
  if (filter === 'awaiting_collection') return AWAITING_COLLECTION_STATUSES;
  return [...READY_TO_SHIP_STATUSES, ...AWAITING_COLLECTION_STATUSES];
}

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
  const connectionId = query.get('connectionId') || undefined;
  if (platformValue && !platform) {
    return NextResponse.json({ error: 'Platform tidak valid' }, { status: 400 });
  }

  const fromValue = query.get('from');
  const toValue = query.get('to');
  if (Boolean(fromValue) !== Boolean(toValue)) {
    return NextResponse.json({ error: 'Rentang tanggal harus lengkap' }, { status: 400 });
  }

  const now = new Date();
  const from = fromValue ? new Date(fromValue) : startOfDay(subDays(now, 6));
  const to = toValue ? new Date(toValue) : endOfDay(now);
  const statusFilter = parseStatusFilter(query.get('statusFilter'));
  const statuses = statusesForFilter(statusFilter);

  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    from.getTime() > to.getTime() ||
    to.getTime() - from.getTime() > MAX_RANGE_DAYS * 24 * 60 * 60 * 1000
  ) {
    return NextResponse.json({ error: 'Tanggal rekap tidak valid' }, { status: 400 });
  }

  const where: Prisma.MarketplaceOrderWhereInput = {
    companyId: authResult.auth.companyId,
    ...(connectionId ? { connectionId } : {}),
    ...(platform ? { connection: { platform } } : {}),
    orderedAt: { gte: from, lte: to },
    status: { in: statuses },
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
    statusFilter,
    statuses,
  });
}
