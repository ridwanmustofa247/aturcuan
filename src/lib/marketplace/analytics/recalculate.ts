import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export async function recalculateMarketplaceProductCosts(input: {
  companyId: string;
  marketplaceProductId: string;
}) {
  const items = await prisma.marketplaceOrderItem.findMany({
    where: {
      companyId: input.companyId,
      marketplaceProductId: input.marketplaceProductId,
    },
    include: { order: { select: { id: true, orderedAt: true } } },
  });
  const orderIds = new Set<string>();
  for (const item of items) {
    const cost = await prisma.marketplaceProductCost.findFirst({
      where: {
        marketplaceProductId: input.marketplaceProductId,
        effectiveFrom: { lte: item.order.orderedAt },
      },
      orderBy: { effectiveFrom: 'desc' },
      select: { unitCost: true },
    });
    const itemCost = (cost?.unitCost ?? new Prisma.Decimal(0)).times(item.quantity);
    await prisma.marketplaceOrderItem.update({
      where: { id: item.id },
      data: { unitCostSnapshot: cost?.unitCost ?? null, costOfGoods: itemCost },
    });
    orderIds.add(item.order.id);
  }

  for (const orderId of orderIds) {
    const [order, aggregate] = await Promise.all([
      prisma.marketplaceOrder.findFirst({
        where: { id: orderId, companyId: input.companyId },
        select: { netRevenue: true },
      }),
      prisma.marketplaceOrderItem.aggregate({
        where: { orderId, companyId: input.companyId },
        _sum: { costOfGoods: true },
      }),
    ]);
    if (!order) continue;
    const costOfGoods = aggregate._sum.costOfGoods ?? new Prisma.Decimal(0);
    await prisma.marketplaceOrder.update({
      where: { id: orderId },
      data: { costOfGoods, profitBeforeAds: order.netRevenue.minus(costOfGoods) },
    });
  }
  return { itemsUpdated: items.length, ordersUpdated: orderIds.size };
}
