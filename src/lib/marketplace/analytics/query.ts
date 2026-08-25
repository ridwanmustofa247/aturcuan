import 'server-only';
import { Prisma, type MarketplacePlatform } from '@prisma/client';
import { format } from 'date-fns';
import { prisma } from '@/lib/prisma';
import { calculateAdRatios } from './calculations';
import {
  groupMarketplaceFeeBreakdown,
  reconcileMarketplaceFeeBreakdown,
} from './fee-breakdown';

const number = (value: Prisma.Decimal | number | null | undefined) => Number(value ?? 0);

export async function getMarketplaceOverview(input: {
  companyId: string;
  from: Date;
  to: Date;
  platform?: MarketplacePlatform;
  connectionId?: string;
  /** Hide the preview-only Shopee data for ordinary marketplace users. */
  includeShopee?: boolean;
}) {
  const connectionWhere: Prisma.MarketplaceConnectionWhereInput = {
    ...(input.includeShopee === false
      ? { platform: input.platform === 'TIKTOK_SHOP' ? 'TIKTOK_SHOP' : { not: 'SHOPEE' } }
      : input.platform
        ? { platform: input.platform }
        : {}),
    ...(input.connectionId ? { id: input.connectionId } : {}),
  };
  const orderWhere: Prisma.MarketplaceOrderWhereInput = {
    companyId: input.companyId,
    orderedAt: { gte: input.from, lte: input.to },
    ...(Object.keys(connectionWhere).length ? { connection: connectionWhere } : {}),
  };
  const adWhere: Prisma.MarketplaceAdMetricWhereInput = {
    companyId: input.companyId,
    date: { gte: input.from, lte: input.to },
    ...(Object.keys(connectionWhere).length
      ? { campaign: { connection: connectionWhere } }
      : {}),
  };

  const [orders, adMetrics, settlements, campaigns, recentSync] = await Promise.all([
    prisma.marketplaceOrder.findMany({
      where: orderWhere,
      select: {
        orderedAt: true,
        grossSales: true,
        sellerDiscount: true,
        platformDiscount: true,
        refundAmount: true,
        marketplaceFee: true,
        sellerShippingCost: true,
        reimbursement: true,
        netRevenue: true,
        costOfGoods: true,
        profitBeforeAds: true,
        fees: { select: { type: true, label: true, amount: true } },
      },
    }),
    prisma.marketplaceAdMetric.findMany({
      where: adWhere,
      include: {
        campaign: {
          select: {
            id: true,
            name: true,
            status: true,
            connection: { select: { platform: true, shopName: true } },
          },
        },
      },
    }),
    prisma.marketplaceSettlement.aggregate({
      where: {
        companyId: input.companyId,
        settledAt: { gte: input.from, lte: input.to },
        ...(Object.keys(connectionWhere).length ? { connection: connectionWhere } : {}),
      },
      _sum: { netAmount: true },
      _count: true,
    }),
    prisma.marketplaceAdCampaign.findMany({
      where: {
        companyId: input.companyId,
        ...(Object.keys(connectionWhere).length ? { connection: connectionWhere } : {}),
      },
      include: {
        connection: { select: { platform: true, shopName: true } },
        metrics: { where: { date: { gte: input.from, lte: input.to } } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.marketplaceSyncLog.findMany({
      where: {
        companyId: input.companyId,
        ...(Object.keys(connectionWhere).length ? { connection: connectionWhere } : {}),
      },
      orderBy: { startedAt: 'desc' },
      take: 8,
      select: {
        id: true,
        resource: true,
        status: true,
        fetched: true,
        errorMessage: true,
        startedAt: true,
        finishedAt: true,
        connection: { select: { platform: true, shopName: true } },
      },
    }),
  ]);

  const totals = orders.reduce(
    (acc, row) => {
      acc.grossSales += number(row.grossSales);
      acc.sellerDiscount += number(row.sellerDiscount);
      acc.platformDiscount += number(row.platformDiscount);
      acc.refunds += number(row.refundAmount);
      acc.marketplaceFees += number(row.marketplaceFee);
      acc.shippingCosts += number(row.sellerShippingCost);
      acc.reimbursements += number(row.reimbursement);
      acc.netRevenue += number(row.netRevenue);
      acc.costOfGoods += number(row.costOfGoods);
      acc.profitBeforeAds += number(row.profitBeforeAds);
      return acc;
    },
    {
      grossSales: 0,
      sellerDiscount: 0,
      platformDiscount: 0,
      refunds: 0,
      marketplaceFees: 0,
      shippingCosts: 0,
      reimbursements: 0,
      netRevenue: 0,
      costOfGoods: 0,
      profitBeforeAds: 0,
    }
  );
  const adTotals = adMetrics.reduce(
    (acc, metric) => {
      acc.spend += number(metric.spend);
      acc.attributedSales += number(metric.attributedSales);
      acc.impressions += metric.impressions;
      acc.clicks += metric.clicks;
      acc.orders += metric.orders;
      return acc;
    },
    { spend: 0, attributedSales: 0, impressions: 0, clicks: 0, orders: 0 }
  );
  const ratios = calculateAdRatios(adTotals);
  const profitAfterAds = totals.profitBeforeAds - adTotals.spend;
  const marketplaceFeeBreakdown = groupMarketplaceFeeBreakdown(
    orders.flatMap((order) =>
      reconcileMarketplaceFeeBreakdown({
        fees: order.fees.map((fee) => ({
          type: fee.type,
          label: fee.label,
          amount: number(fee.amount),
        })),
        total: number(order.marketplaceFee),
        fallbackLabel: 'Biaya marketplace lainnya',
      })
    )
  );

  const trendMap = new Map<
    string,
    { date: string; grossSales: number; netRevenue: number; profit: number; adSpend: number }
  >();
  for (const order of orders) {
    const key = format(order.orderedAt, 'yyyy-MM-dd');
    const current = trendMap.get(key) ?? {
      date: key,
      grossSales: 0,
      netRevenue: 0,
      profit: 0,
      adSpend: 0,
    };
    // Chart "Penjualan" mirrors Seller Center Total Pendapatan (after seller discount).
    current.grossSales += Math.max(0, number(order.grossSales) - number(order.sellerDiscount));
    current.netRevenue += number(order.netRevenue);
    current.profit += number(order.profitBeforeAds);
    trendMap.set(key, current);
  }
  for (const metric of adMetrics) {
    const key = format(metric.date, 'yyyy-MM-dd');
    const current = trendMap.get(key) ?? {
      date: key,
      grossSales: 0,
      netRevenue: 0,
      profit: 0,
      adSpend: 0,
    };
    current.adSpend += number(metric.spend);
    current.profit -= number(metric.spend);
    trendMap.set(key, current);
  }

  return {
    totals: {
      ...totals,
      orderCount: orders.length,
      adSpend: adTotals.spend,
      attributedSales: adTotals.attributedSales,
      profitAfterAds,
      marketplaceFeeBreakdown,
      marginPercent: totals.netRevenue > 0 ? (profitAfterAds / totals.netRevenue) * 100 : null,
      settledNetAmount: number(settlements._sum.netAmount),
      settlementCount: settlements._count,
      ...ratios,
    },
    trend: [...trendMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    campaigns: campaigns.map((campaign) => {
      const aggregate = campaign.metrics.reduce(
        (acc, metric) => {
          acc.spend += number(metric.spend);
          acc.sales += number(metric.attributedSales);
          acc.impressions += metric.impressions;
          acc.clicks += metric.clicks;
          acc.orders += metric.orders;
          return acc;
        },
        { spend: 0, sales: 0, impressions: 0, clicks: 0, orders: 0 }
      );
      return {
        id: campaign.id,
        name: campaign.name,
        status: campaign.status,
        platform: campaign.connection.platform,
        shopName: campaign.connection.shopName,
        spend: aggregate.spend,
        attributedSales: aggregate.sales,
        ...calculateAdRatios({
          spend: aggregate.spend,
          attributedSales: aggregate.sales,
          impressions: aggregate.impressions,
          clicks: aggregate.clicks,
          orders: aggregate.orders,
        }),
      };
    }),
    recentSync,
  };
}
