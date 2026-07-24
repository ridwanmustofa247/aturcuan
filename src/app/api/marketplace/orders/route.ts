import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { requireMarketplacePreviewAccess } from '@/lib/marketplace/access';
import { sanitizeMarketplaceOrderCosts } from '@/lib/marketplace/analytics/recalculate';
import { prisma } from '@/lib/prisma';
import { parseMarketplacePlatform } from '@/lib/marketplace/providers';

export async function GET(request: Request) {
  const authResult = await requireMarketplacePreviewAccess();
  if (!authResult.ok) return authResult.response;
  const query = new URL(request.url).searchParams;
  const page = Math.max(1, Number(query.get('page') || 1));
  const pageSize = Math.min(100, Math.max(1, Number(query.get('pageSize') || 25)));
  const platformValue = query.get('platform');
  const platform = platformValue ? parseMarketplacePlatform(platformValue) : undefined;
  const from = query.get('from') ? new Date(query.get('from')!) : undefined;
  const to = query.get('to') ? new Date(query.get('to')!) : undefined;

  // Drop phantom HPP left by older wrong SKU matching before rendering.
  await sanitizeMarketplaceOrderCosts({
    companyId: authResult.auth.companyId,
    connectionId: query.get('connectionId') || undefined,
  });

  const where: Prisma.MarketplaceOrderWhereInput = {
    companyId: authResult.auth.companyId,
    ...(query.get('status') ? { status: query.get('status')! } : {}),
    ...(query.get('connectionId') ? { connectionId: query.get('connectionId')! } : {}),
    ...(platform ? { connection: { platform } } : {}),
    ...(from || to
      ? {
          orderedAt: {
            ...(from && !Number.isNaN(from.getTime()) ? { gte: from } : {}),
            ...(to && !Number.isNaN(to.getTime()) ? { lte: to } : {}),
          },
        }
      : {}),
  };
  const [orders, total] = await Promise.all([
    prisma.marketplaceOrder.findMany({
      where,
      include: {
        connection: { select: { platform: true, shopName: true } },
        items: { select: { name: true, externalSku: true, quantity: true, unitCostSnapshot: true } },
        fees: { select: { type: true, label: true, amount: true } },
      },
      orderBy: { orderedAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.marketplaceOrder.count({ where }),
  ]);

  // Settlement rows tell whether the payout for a delivered order has cleared.
  const settlements = orders.length
    ? await prisma.marketplaceSettlement.findMany({
        where: {
          companyId: authResult.auth.companyId,
          externalOrderId: { in: orders.map((order) => order.externalOrderId) },
        },
        select: { connectionId: true, externalOrderId: true, settledAt: true },
      })
    : [];
  const settledAtByOrder = new Map<string, Date | null>();
  for (const settlement of settlements) {
    if (!settlement.externalOrderId) continue;
    const key = `${settlement.connectionId}:${settlement.externalOrderId}`;
    const current = settledAtByOrder.get(key);
    if (current === undefined || (settlement.settledAt && !current)) {
      settledAtByOrder.set(key, settlement.settledAt);
    }
  }

  return NextResponse.json({
    orders: orders.map((order) => ({
      ...order,
      settledAt:
        settledAtByOrder.get(`${order.connectionId}:${order.externalOrderId}`) ?? null,
      isSettled: settledAtByOrder.has(`${order.connectionId}:${order.externalOrderId}`),
      grossSales: Number(order.grossSales),
      sellerDiscount: Number(order.sellerDiscount),
      platformDiscount: Number(order.platformDiscount),
      refundAmount: Number(order.refundAmount),
      marketplaceFee: Number(order.marketplaceFee),
      sellerShippingCost: Number(order.sellerShippingCost),
      reimbursement: Number(order.reimbursement),
      netRevenue: Number(order.netRevenue),
      costOfGoods: Number(order.costOfGoods),
      profitBeforeAds: Number(order.profitBeforeAds),
      items: order.items.map((item) => ({
        ...item,
        quantity: Number(item.quantity),
        unitCostSnapshot: item.unitCostSnapshot == null ? null : Number(item.unitCostSnapshot),
      })),
      fees: order.fees.map((fee) => ({ ...fee, amount: Number(fee.amount) })),
    })),
    pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) },
  });
}
