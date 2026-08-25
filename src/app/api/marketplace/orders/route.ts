import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { canAccessMarketplacePlatform, requireMarketplaceAccess, shopeeComingSoonResponse } from '@/lib/marketplace/access';
import {
  averageMarketplaceFeeRate,
  estimateMarketplaceFee,
} from '@/lib/marketplace/analytics/calculations';
import { sanitizeMarketplaceOrderCosts } from '@/lib/marketplace/analytics/recalculate';
import { prisma } from '@/lib/prisma';
import { parseMarketplacePlatform } from '@/lib/marketplace/providers';

const CANCELLED_ORDER_STATUSES = ['CANCELLED', 'IN_CANCEL', 'RETURNED', 'TO_RETURN'];

export async function GET(request: Request) {
  const authResult = await requireMarketplaceAccess();
  if (!authResult.ok) return authResult.response;
  const query = new URL(request.url).searchParams;
  const page = Math.max(1, Number(query.get('page') || 1));
  const pageSize = Math.min(100, Math.max(1, Number(query.get('pageSize') || 25)));
  const platformValue = query.get('platform');
  const platform = platformValue ? parseMarketplacePlatform(platformValue) : undefined;
  const from = query.get('from') ? new Date(query.get('from')!) : undefined;
  const to = query.get('to') ? new Date(query.get('to')!) : undefined;
  const createdSince = query.get('createdSince')
    ? new Date(query.get('createdSince')!)
    : undefined;
  const connectionId = query.get('connectionId') || undefined;
  const search = query.get('search')?.trim().slice(0, 120) || undefined;
  const status = query.get('status')?.trim().toUpperCase() || undefined;
  const profit = query.get('profit');
  const payment = query.get('payment');
  if (platformValue && !platform) {
    return NextResponse.json({ error: 'Platform tidak valid' }, { status: 400 });
  }
  if (!canAccessMarketplacePlatform(authResult.auth, platform)) {
    return shopeeComingSoonResponse();
  }

  const requestedConnection = connectionId
    ? await prisma.marketplaceConnection.findFirst({
        where: {
          id: connectionId,
          companyId: authResult.auth.companyId,
        },
        select: { platform: true },
      })
    : null;
  if (!canAccessMarketplacePlatform(authResult.auth, requestedConnection?.platform)) {
    return shopeeComingSoonResponse();
  }

  const connectionWhere: Prisma.MarketplaceConnectionWhereInput = {
    ...(connectionId ? { id: connectionId } : {}),
    ...(platform
      ? { platform }
      : !canAccessMarketplacePlatform(authResult.auth, 'SHOPEE')
        ? { platform: { not: 'SHOPEE' } }
        : {}),
  };


  // Drop phantom HPP left by older wrong SKU matching before rendering.
  await sanitizeMarketplaceOrderCosts({
    companyId: authResult.auth.companyId,
    connectionId,
  });

  const baseWhere: Prisma.MarketplaceOrderWhereInput = {
    companyId: authResult.auth.companyId,
    ...(Object.keys(connectionWhere).length ? { connection: connectionWhere } : {}),
    ...(from || to
      ? {
          orderedAt: {
            ...(from && !Number.isNaN(from.getTime()) ? { gte: from } : {}),
            ...(to && !Number.isNaN(to.getTime()) ? { lte: to } : {}),
          },
        }
      : {}),
    ...(createdSince && !Number.isNaN(createdSince.getTime())
      ? { createdAt: { gt: createdSince } }
      : {}),
    ...(search
      ? {
          OR: [
            { externalOrderId: { contains: search } },
            { orderNumber: { contains: search } },
            { buyerAlias: { contains: search } },
            {
              items: {
                some: {
                  OR: [
                    { name: { contains: search } },
                    { externalSku: { contains: search } },
                  ],
                },
              },
            },
          ],
        }
      : {}),
  };
  const where: Prisma.MarketplaceOrderWhereInput = { ...baseWhere };
  if (status) where.status = status;
  if (profit === 'profit') {
    where.profitBeforeAds = { gt: 0 };
    where.NOT = { status: { in: CANCELLED_ORDER_STATUSES } };
  } else if (profit === 'loss') {
    where.profitBeforeAds = { lt: 0 };
    where.NOT = { status: { in: CANCELLED_ORDER_STATUSES } };
  } else if (profit === 'break_even') {
    where.profitBeforeAds = { equals: 0 };
    where.NOT = { status: { in: CANCELLED_ORDER_STATUSES } };
  }
  if (payment === 'cod') where.isCod = true;
  if (payment === 'non_cod') where.isCod = false;

  const [orders, total, feeSamples, statusGroups] = await Promise.all([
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
    // Recent fees for this shop → last-resort estimate when Finance unsettled is missing.
    prisma.marketplaceOrder.findMany({
      where: {
        companyId: authResult.auth.companyId,
        marketplaceFee: { gt: 0 },
        ...(Object.keys(connectionWhere).length ? { connection: connectionWhere } : {}),
      },
      select: {
        marketplaceFee: true,
        grossSales: true,
        sellerDiscount: true,
        refundAmount: true,
      },
      orderBy: { orderedAt: 'desc' },
      take: 80,
    }),
    prisma.marketplaceOrder.groupBy({
      by: ['status'],
      where: baseWhere,
      _count: { _all: true },
    }),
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

  const feeRate = averageMarketplaceFeeRate(feeSamples);

  return NextResponse.json({
    orders: orders.map((order) => {
      const marketplaceFee = Number(order.marketplaceFee);
      const grossSales = Number(order.grossSales);
      const sellerDiscount = Number(order.sellerDiscount);
      const refundAmount = Number(order.refundAmount);
      const sellerShippingCost = Number(order.sellerShippingCost);
      const reimbursement = Number(order.reimbursement);
      const costOfGoods = Number(order.costOfGoods);
      const profitBeforeAds = Number(order.profitBeforeAds);
      const isSettled = settledAtByOrder.has(`${order.connectionId}:${order.externalOrderId}`);
      const financeTotalBiaya = marketplaceFee + sellerShippingCost;
      // Finished / settled orders show final numbers — never an "Estimasi" badge.
      const isFinishedOrder =
        isSettled
        || /^(COMPLETED|DELIVERED|CANCELLED|IN_CANCEL|RETURNED|TO_RETURN)/i.test(order.status);
      // Finance / unsettled est_* first. Shop-average only when Finance still empty.
      const feeIsEstimated = !isFinishedOrder && financeTotalBiaya > 0;
      const needsRateFallback =
        !isFinishedOrder
        && financeTotalBiaya <= 0
        && grossSales > 0;
      const estimatedMarketplaceFee = needsRateFallback
        ? Number(
            estimateMarketplaceFee({
              grossSales,
              sellerDiscount,
              refundAmount,
              feeRate,
            }).toFixed(2)
          )
        : null;
      const estimatedProfitBeforeAds =
        estimatedMarketplaceFee == null
          ? null
          : Number(
              (
                grossSales -
                sellerDiscount -
                refundAmount -
                estimatedMarketplaceFee -
                sellerShippingCost +
                reimbursement -
                costOfGoods
              ).toFixed(2)
            );

      return {
        ...order,
        settledAt:
          settledAtByOrder.get(`${order.connectionId}:${order.externalOrderId}`) ?? null,
        isSettled,
        feeIsEstimated: feeIsEstimated || needsRateFallback,
        estimatedMarketplaceFee,
        estimatedProfitBeforeAds,
        estimatedFeeRate: needsRateFallback ? feeRate : null,
        grossSales,
        sellerDiscount,
        platformDiscount: Number(order.platformDiscount),
        refundAmount,
        marketplaceFee,
        sellerShippingCost,
        reimbursement,
        netRevenue: Number(order.netRevenue),
        costOfGoods,
        profitBeforeAds,
        items: order.items.map((item) => ({
          ...item,
          quantity: Number(item.quantity),
          unitCostSnapshot: item.unitCostSnapshot == null ? null : Number(item.unitCostSnapshot),
        })),
        fees: order.fees.map((fee) => ({ ...fee, amount: Number(fee.amount) })),
      };
    }),
    pagination: { page, pageSize, total, pages: Math.ceil(total / pageSize) },
    filters: {
      statuses: statusGroups
        .map((group) => ({ value: group.status, count: group._count._all }))
        .sort((left, right) => left.value.localeCompare(right.value)),
    },
  });
}
