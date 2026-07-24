import 'server-only';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

type UpdatedOrder = {
  id: string;
  costOfGoods: number;
  profitBeforeAds: number;
};

async function refreshOrderTotals(companyId: string, orderIds: Iterable<string>) {
  const updatedOrders: UpdatedOrder[] = [];
  for (const orderId of orderIds) {
    const [order, aggregate] = await Promise.all([
      prisma.marketplaceOrder.findFirst({
        where: { id: orderId, companyId },
        select: { netRevenue: true },
      }),
      prisma.marketplaceOrderItem.aggregate({
        where: { orderId, companyId },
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
  return updatedOrders;
}

/** Remove phantom HPP left over from bad SKU matches or deleted cost rows. */
export async function sanitizeMarketplaceOrderCosts(input: {
  companyId: string;
  connectionId?: string;
}) {
  const staleItems = await prisma.marketplaceOrderItem.findMany({
    where: {
      companyId: input.companyId,
      costOfGoods: { gt: 0 },
      ...(input.connectionId ? { order: { connectionId: input.connectionId } } : {}),
    },
    include: {
      order: { select: { id: true, orderedAt: true } },
      marketplaceProduct: {
        select: {
          id: true,
          costs: {
            orderBy: { effectiveFrom: 'desc' },
            select: { unitCost: true, effectiveFrom: true },
          },
        },
      },
    },
    take: 1_000,
  });

  const orderIds = new Set<string>();
  for (const item of staleItems) {
    const applicable = item.marketplaceProduct?.costs.find(
      (cost) => cost.effectiveFrom.getTime() <= item.order.orderedAt.getTime()
    );
    const unitCost = applicable?.unitCost;
    const hasRealCost = Boolean(unitCost && !unitCost.isZero());
    if (hasRealCost) {
      const nextCost = unitCost!.times(item.quantity);
      if (!nextCost.equals(item.costOfGoods) || !item.unitCostSnapshot?.equals(unitCost!)) {
        await prisma.marketplaceOrderItem.update({
          where: { id: item.id },
          data: { unitCostSnapshot: unitCost!, costOfGoods: nextCost },
        });
        orderIds.add(item.order.id);
      }
      continue;
    }
    await prisma.marketplaceOrderItem.update({
      where: { id: item.id },
      data: {
        marketplaceProductId: item.marketplaceProductId,
        unitCostSnapshot: null,
        costOfGoods: 0,
      },
    });
    orderIds.add(item.order.id);
  }

  return {
    itemsCleared: staleItems.length,
    orders: await refreshOrderTotals(input.companyId, orderIds),
  };
}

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
  if (!product) {
    return { itemsUpdated: 0, ordersUpdated: 0, orders: [] as UpdatedOrder[] };
  }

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
    const hasRealCost = Boolean(cost?.unitCost && !cost.unitCost.isZero());
    const itemCost = hasRealCost
      ? cost!.unitCost.times(item.quantity)
      : new Prisma.Decimal(0);
    await prisma.marketplaceOrderItem.update({
      where: { id: item.id },
      data: {
        unitCostSnapshot: hasRealCost ? cost!.unitCost : null,
        costOfGoods: itemCost,
      },
    });
    orderIds.add(item.order.id);
  }

  // Also wipe other phantom HPP rows on this shop.
  const sanitized = await sanitizeMarketplaceOrderCosts({
    companyId: input.companyId,
    connectionId: product.connectionId,
  });
  for (const order of sanitized.orders) orderIds.add(order.id);

  const updatedOrders = await refreshOrderTotals(input.companyId, orderIds);
  return {
    itemsUpdated: items.length,
    ordersUpdated: updatedOrders.length,
    orders: updatedOrders,
  };
}
