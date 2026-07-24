import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export async function recalculateMarketplaceProductCosts(input: {
  companyId: string;
  marketplaceProductId: string;
}) {
  const product = await prisma.marketplaceProduct.findFirst({
    where: { id: input.marketplaceProductId, companyId: input.companyId },
    select: {
      id: true,
      connectionId: true,
      externalProductId: true,
      externalSku: true,
    },
  });
  if (!product) return { itemsUpdated: 0, ordersUpdated: 0, orders: [] as Array<{
    id: string;
    costOfGoods: number;
    profitBeforeAds: number;
  }> };

  // Relink order lines that belong to this SKU (fixes older productId-only matches).
  await prisma.marketplaceOrderItem.updateMany({
    where: {
      companyId: input.companyId,
      order: { connectionId: product.connectionId },
      OR: [
        { externalSku: product.externalSku },
        {
          externalProductId: product.externalProductId,
          externalSku: product.externalSku,
        },
      ],
    },
    data: { marketplaceProductId: product.id },
  });

  // Detach lines incorrectly linked to this product (wrong variant).
  await prisma.marketplaceOrderItem.updateMany({
    where: {
      companyId: input.companyId,
      marketplaceProductId: product.id,
      NOT: { externalSku: product.externalSku },
    },
    data: { marketplaceProductId: null, unitCostSnapshot: null, costOfGoods: 0 },
  });

  const items = await prisma.marketplaceOrderItem.findMany({
    where: {
      companyId: input.companyId,
      marketplaceProductId: product.id,
    },
    include: { order: { select: { id: true, orderedAt: true } } },
  });
  const orderIds = new Set<string>();
  for (const item of items) {
    const cost = await prisma.marketplaceProductCost.findFirst({
      where: {
        marketplaceProductId: product.id,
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

  // Orders that lost this product still need totals refreshed.
  const detachedOrders = await prisma.marketplaceOrder.findMany({
    where: {
      companyId: input.companyId,
      connectionId: product.connectionId,
      items: { some: { marketplaceProductId: null, costOfGoods: 0 } },
      id: { notIn: [...orderIds] },
    },
    select: { id: true },
    take: 200,
  });
  for (const row of detachedOrders) orderIds.add(row.id);

  const updatedOrders: Array<{
    id: string;
    costOfGoods: number;
    profitBeforeAds: number;
  }> = [];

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
    const profitBeforeAds = order.netRevenue.minus(costOfGoods);
    await prisma.marketplaceOrder.update({
      where: { id: orderId },
      data: { costOfGoods, profitBeforeAds },
    });
    updatedOrders.push({
      id: orderId,
      costOfGoods: Number(costOfGoods),
      profitBeforeAds: Number(profitBeforeAds),
    });
  }
  return {
    itemsUpdated: items.length,
    ordersUpdated: updatedOrders.length,
    orders: updatedOrders,
  };
}
