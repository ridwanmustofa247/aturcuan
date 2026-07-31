import 'server-only';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';
import { randomUUID } from 'node:crypto';
import { Prisma, type MarketplaceConnection } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { calculateProfit } from '@/lib/marketplace/analytics/calculations';
import { connectionCredentials } from '@/lib/marketplace/connections';
import { encryptMarketplaceSecret, sha256 } from '@/lib/marketplace/crypto';
import { marketplaceProvider } from '@/lib/marketplace/providers';
import { compactMarketplaceThumbnailUrl } from '@/lib/marketplace/thumbnail';
import type {
  MarketplaceCredentials,
  MarketplaceSyncResource,
  NormalizedAdCampaign,
  NormalizedOrder,
  NormalizedProduct,
  NormalizedSettlement,
} from '@/lib/marketplace/types';

const MAX_PAGES_PER_RUN = 20;
const BACKFILL_DAYS = 90;
/** Keep each HTTP sync under Cloudflare/proxy timeouts (~100s). */
const DATE_CHUNK_DAYS = 7;
const MAX_DATE_CHUNKS_PER_RUN = 3;
const MAX_FINANCE_CHUNKS_PER_RUN = 1;
/**
 * Leave one connection available for sync metadata and lock updates when the
 * production pool uses its default of three connections.
 */
const SYNC_WRITE_CONCURRENCY = 2;

type Counters = { fetched: number; created: number; updated: number };
type SyncResult = Counters & {
  hasMore: boolean;
  warning?: string;
  /** Resume a date-window sync from this point after its previous chunks completed. */
  nextFrom?: string;
  /** Resume the next provider page without replaying the preceding pages. */
  nextCursor?: string;
};

const catalogVariantKey = (product: Pick<NormalizedProduct, 'externalProductId' | 'externalSku'>) =>
  `${product.externalProductId}\u0000${product.externalSku}`;

const ACTIVE_MARKETPLACE_PRODUCT_STATUSES = new Set([
  'ACTIVE',
  'ACTIVATE',
  'NORMAL',
  'ONLINE',
  'PUBLISHED',
]);

function isActiveMarketplaceProduct(product: NormalizedProduct) {
  return ACTIVE_MARKETPLACE_PRODUCT_STATUSES.has(product.status.trim().toUpperCase());
}

type CatalogProduct = {
  id: string;
  externalSku: string;
  name: string;
  thumbnailUrl: string | null;
  status: string;
  productId: string | null;
  costs: Array<{ unitCost: Prisma.Decimal; effectiveFrom: Date }>;
};

function emptyCounters(): Counters {
  return { fetched: 0, created: 0, updated: 0 };
}

function mergeCounters(target: Counters, next: Counters) {
  target.fetched += next.fetched;
  target.created += next.created;
  target.updated += next.updated;
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function orderItemDiscountTotal(
  order: NormalizedOrder,
  field: 'sellerDiscount' | 'platformDiscount'
) {
  return order.items.reduce(
    (total, item) => total.plus(new Prisma.Decimal(item[field] || 0).abs()),
    new Prisma.Decimal(0)
  );
}

/** Prefer the order-level value, but retain item-level discounts from thin order responses. */
function resolvedOrderDiscount(
  order: NormalizedOrder,
  field: 'sellerDiscount' | 'platformDiscount'
) {
  const orderLevel = new Prisma.Decimal(order[field] || 0).abs();
  return orderLevel.greaterThan(0) ? orderLevel : orderItemDiscountTotal(order, field);
}

async function usableCredentials(connection: MarketplaceConnection) {
  const provider = marketplaceProvider(connection.platform);
  const credentials = connectionCredentials(connection);
  const expiresSoon =
    connection.accessTokenExpiresAt &&
    connection.accessTokenExpiresAt.getTime() <= Date.now() + 5 * 60 * 1000;
  if (!expiresSoon) return credentials;

  const refreshed = await provider.refreshCredentials(credentials);
  await prisma.marketplaceConnection.update({
    where: { id: connection.id },
    data: {
      credentialsEncrypted: encryptMarketplaceSecret(refreshed.credentials),
      accessTokenExpiresAt: refreshed.accessTokenExpiresAt,
      refreshTokenExpiresAt: refreshed.refreshTokenExpiresAt,
      status: 'ACTIVE',
      lastSyncError: null,
    },
  });
  return refreshed.credentials;
}

async function upsertProduct(
  connection: MarketplaceConnection,
  product: NormalizedProduct,
  createdVariants?: Set<string>
) {
  const thumbnailUrl = compactMarketplaceThumbnailUrl(product.thumbnailUrl) ?? null;
  const key = {
    connectionId: connection.id,
    externalProductId: product.externalProductId,
    externalSku: product.externalSku,
  };
  const existingExact = await prisma.marketplaceProduct.findUnique({
    where: { connectionId_externalProductId_externalSku: key },
    select: { id: true },
  });

  if (!existingExact) {
    const legacy = await prisma.marketplaceProduct.findFirst({
      where: {
        connectionId: connection.id,
        externalProductId: product.externalProductId,
        name: { endsWith: ` - ${product.externalSku}` },
        externalSku: { not: product.externalSku },
      },
      select: { id: true },
    });
    if (legacy) {
      await prisma.marketplaceProduct.update({
        where: { id: legacy.id },
        data: {
          externalSku: product.externalSku,
          name: product.name,
          thumbnailUrl,
          status: product.status,
        },
      });
      return 'updated';
    }
  }

  await prisma.marketplaceProduct.upsert({
    where: { connectionId_externalProductId_externalSku: key },
    create: {
      companyId: connection.companyId,
      connectionId: connection.id,
      externalProductId: product.externalProductId,
      externalSku: product.externalSku,
      name: product.name,
      thumbnailUrl,
      status: product.status,
    },
    update: {
      name: product.name,
      thumbnailUrl,
      status: product.status,
    },
  });
  if (!existingExact) createdVariants?.add(catalogVariantKey(product));
  return existingExact ? 'updated' : 'created';
}

/**
 * A marketplace SKU can be edited without changing its parent product ID. The catalog key
 * includes the SKU, so reconcile variants received in the same product page and retire any
 * old SKU that is no longer returned by the marketplace.
 */
async function reconcileProductVariants(
  connection: MarketplaceConnection,
  products: NormalizedProduct[],
  createdVariants: Set<string>
) {
  const byExternalProductId = new Map<string, NormalizedProduct[]>();
  for (const product of products) {
    const group = byExternalProductId.get(product.externalProductId) ?? [];
    group.push(product);
    byExternalProductId.set(product.externalProductId, group);
  }

  for (const [externalProductId, incoming] of byExternalProductId) {
    const current = (await prisma.marketplaceProduct.findMany({
      where: { connectionId: connection.id, externalProductId },
      select: {
        id: true,
        externalSku: true,
        name: true,
        thumbnailUrl: true,
        status: true,
        productId: true,
        costs: { select: { unitCost: true, effectiveFrom: true } },
      },
    })) as CatalogProduct[];
    const incomingSkus = new Set(incoming.map((product) => product.externalSku));
    const stale = current.filter((product) => !incomingSkus.has(product.externalSku));
    const fresh = current.filter((product) => createdVariants.has(catalogVariantKey({
      externalProductId,
      externalSku: product.externalSku,
    })));
    const mergedStaleIds = new Set<string>();
    const consumedFreshIds = new Set<string>();

    for (const oldProduct of stale) {
      const sameName = fresh.filter(
        (product) => !consumedFreshIds.has(product.id) && product.name === oldProduct.name
      );
      // A one-variant product can have a SKU-only name, so its name changes together with the SKU.
      const replacement =
        sameName.length === 1
          ? sameName[0]
          : stale.length === 1 && fresh.length === 1
            ? fresh[0]
            : null;
      if (!replacement) continue;

      await prisma.$transaction(async (tx) => {
        for (const cost of replacement.costs) {
          await tx.marketplaceProductCost.upsert({
            where: {
              marketplaceProductId_effectiveFrom: {
                marketplaceProductId: oldProduct.id,
                effectiveFrom: cost.effectiveFrom,
              },
            },
            create: {
              companyId: connection.companyId,
              marketplaceProductId: oldProduct.id,
              unitCost: cost.unitCost,
              effectiveFrom: cost.effectiveFrom,
            },
            update: {},
          });
        }
        await tx.marketplaceProduct.delete({ where: { id: replacement.id } });
        await tx.marketplaceProduct.update({
          where: { id: oldProduct.id },
          data: {
            externalSku: replacement.externalSku,
            name: replacement.name,
            thumbnailUrl: replacement.thumbnailUrl,
            status: replacement.status,
            ...(oldProduct.productId ? {} : { productId: replacement.productId }),
          },
        });
      });
      mergedStaleIds.add(oldProduct.id);
      consumedFreshIds.add(replacement.id);
    }

    const staleIds = stale
      .filter((product) => !mergedStaleIds.has(product.id) && product.status !== 'ARCHIVED')
      .map((product) => product.id);
    if (staleIds.length) {
      await prisma.marketplaceProduct.updateMany({
        where: { id: { in: staleIds } },
        data: { status: 'ARCHIVED' },
      });
    }
  }
}

/** Hide catalog rows that are no longer returned by a completed active-product sync. */
async function archiveProductsOutsideActiveCatalog(
  connection: MarketplaceConnection,
  activeProductKeys: Set<string>
) {
  const catalog = await prisma.marketplaceProduct.findMany({
    where: {
      connectionId: connection.id,
      status: { not: 'ARCHIVED' },
    },
    select: { id: true, externalProductId: true, externalSku: true },
  });
  const archivedIds = catalog
    .filter((product) => !activeProductKeys.has(catalogVariantKey(product)))
    .map((product) => product.id);

  if (archivedIds.length) {
    await prisma.marketplaceProduct.updateMany({
      where: { id: { in: archivedIds } },
      data: { status: 'ARCHIVED' },
    });
  }
}

async function productAndCost(
  connection: MarketplaceConnection,
  item: NormalizedOrder['items'][number],
  orderedAt: Date
) {
  const skuCandidates = [item.externalSku, item.externalSkuId].filter(
    (value, index, list): value is string => Boolean(value) && list.indexOf(value) === index
  );
  const product =
    (item.externalProductId && skuCandidates.length
      ? await prisma.marketplaceProduct.findFirst({
          where: {
            connectionId: connection.id,
            externalProductId: item.externalProductId,
            externalSku: { in: skuCandidates },
          },
          select: {
            id: true,
            costs: {
              where: { effectiveFrom: { lte: orderedAt } },
              orderBy: { effectiveFrom: 'desc' },
              take: 1,
              select: { unitCost: true },
            },
          },
        })
      : null)
    ?? (skuCandidates.length
      ? await prisma.marketplaceProduct.findFirst({
          where: {
            connectionId: connection.id,
            externalSku: { in: skuCandidates },
          },
          select: {
            id: true,
            costs: {
              where: { effectiveFrom: { lte: orderedAt } },
              orderBy: { effectiveFrom: 'desc' },
              take: 1,
              select: { unitCost: true },
            },
          },
        })
      : null)
    ?? (item.externalProductId
      ? await (async () => {
          const matches = await prisma.marketplaceProduct.findMany({
            where: {
              connectionId: connection.id,
              externalProductId: item.externalProductId,
            },
            take: 2,
            select: {
              id: true,
              costs: {
                where: { effectiveFrom: { lte: orderedAt } },
                orderBy: { effectiveFrom: 'desc' },
                take: 1,
                select: { unitCost: true },
              },
            },
          });
          return matches.length === 1 ? matches[0] : null;
        })()
      : null);

  return {
    marketplaceProductId: product?.id,
    unitCost: product?.costs[0]?.unitCost ?? null,
  };
}

async function orderIdsWithSavedFinance(
  connection: MarketplaceConnection,
  from: Date,
  to: Date
) {
  const orders = await prisma.marketplaceOrder.findMany({
    where: {
      connectionId: connection.id,
      orderedAt: { gte: from, lt: to },
      marketplaceFee: { gt: 0 },
    },
    select: { externalOrderId: true },
  });
  return orders.map((order) => order.externalOrderId);
}

async function upsertOrder(connection: MarketplaceConnection, order: NormalizedOrder) {
  const existing = await prisma.marketplaceOrder.findUnique({
    where: {
      connectionId_externalOrderId: {
        connectionId: connection.id,
        externalOrderId: order.externalOrderId,
      },
    },
    select: {
      id: true,
      marketplaceFee: true,
      sellerShippingCost: true,
      refundAmount: true,
    },
  });

  await prisma.$transaction(async (tx) => {
    const saved = await tx.marketplaceOrder.upsert({
      where: {
        connectionId_externalOrderId: {
          connectionId: connection.id,
          externalOrderId: order.externalOrderId,
        },
      },
      create: {
        companyId: connection.companyId,
        connectionId: connection.id,
        externalOrderId: order.externalOrderId,
        orderNumber: order.orderNumber,
        status: order.status,
        currency: order.currency,
        orderedAt: order.orderedAt,
        paidAt: order.paidAt,
        completedAt: order.completedAt,
        buyerAlias: order.buyerAlias,
        isCod: Boolean(order.isCod),
        sourceUpdatedAt: order.sourceUpdatedAt,
        rawPayloadHash: sha256(JSON.stringify(order.rawPayload)),
      },
      update: {
        orderNumber: order.orderNumber,
        status: order.status,
        currency: order.currency,
        paidAt: order.paidAt,
        completedAt: order.completedAt,
        buyerAlias: order.buyerAlias,
        isCod: Boolean(order.isCod),
        sourceUpdatedAt: order.sourceUpdatedAt,
        rawPayloadHash: sha256(JSON.stringify(order.rawPayload)),
      },
    });

    // Never blank out richer Finance fees when a re-sync gets an empty Finance response
    // (common under TikTok Finance rate limits). Same idea as settlement upsert.
    const incomingFeeTotal = order.fees.reduce(
      (sum, fee) => sum.plus(new Prisma.Decimal(fee.amount).abs()),
      new Prisma.Decimal(0)
    );
    const existingFee = existing?.marketplaceFee ?? new Prisma.Decimal(0);
    const keepExistingFees = incomingFeeTotal.lessThanOrEqualTo(0) && existingFee.greaterThan(0);
    const incomingRefundTotal = order.refunds.reduce(
      (sum, refund) => sum.plus(new Prisma.Decimal(refund.amount).abs()),
      new Prisma.Decimal(0)
    );
    const existingRefund = existing?.refundAmount ?? new Prisma.Decimal(0);
    // Neither order-list API reliably includes historical refunds. Keep the
    // settlement value until a later response provides an explicit refund list.
    const keepExistingRefunds =
      incomingRefundTotal.lessThanOrEqualTo(0) && existingRefund.greaterThan(0);
    const incomingShipping = new Prisma.Decimal(order.sellerShippingCost || 0).abs();
    const existingShipping = existing?.sellerShippingCost ?? new Prisma.Decimal(0);
    const sellerShippingCost = incomingShipping.greaterThan(0)
      ? incomingShipping
      : existingShipping;

    await Promise.all([
      tx.marketplaceOrderItem.deleteMany({ where: { orderId: saved.id } }),
      ...(keepExistingFees
        ? []
        : [tx.marketplaceFee.deleteMany({ where: { orderId: saved.id } })]),
      ...(keepExistingRefunds
        ? []
        : [tx.marketplaceRefund.deleteMany({ where: { orderId: saved.id } })]),
    ]);

    const costOfGoods: Prisma.Decimal[] = [];
    const itemGrossSales: Prisma.Decimal[] = [];
    for (const item of order.items) {
      const mapped = await productAndCost(connection, item, order.orderedAt);
      const quantity = new Prisma.Decimal(item.quantity);
      const unitCost = mapped.unitCost;
      const itemCost = unitCost ? unitCost.times(quantity) : new Prisma.Decimal(0);
      costOfGoods.push(itemCost);
      itemGrossSales.push(new Prisma.Decimal(item.unitPrice).times(quantity));
      await tx.marketplaceOrderItem.create({
        data: {
          companyId: connection.companyId,
          orderId: saved.id,
          marketplaceProductId: mapped.marketplaceProductId,
          externalItemId: item.externalItemId,
          externalProductId: item.externalProductId,
          externalSku: item.externalSku,
          name: item.name,
          quantity,
          unitPrice: new Prisma.Decimal(item.unitPrice),
          sellerDiscount: new Prisma.Decimal(item.sellerDiscount),
          platformDiscount: new Prisma.Decimal(item.platformDiscount),
          lineTotal: new Prisma.Decimal(item.lineTotal),
          unitCostSnapshot: unitCost,
          costOfGoods: itemCost,
        },
      });
    }

    if (!keepExistingFees && order.fees.length > 0) {
      await tx.marketplaceFee.createMany({
        data: order.fees.map((fee) => ({
          companyId: connection.companyId,
          orderId: saved.id,
          externalId: fee.externalId,
          type: fee.type,
          label: fee.label,
          amount: new Prisma.Decimal(fee.amount).abs(),
        })),
      });
    }
    if (order.refunds.length > 0) {
      await tx.marketplaceRefund.createMany({
        data: order.refunds.map((refund) => ({
          companyId: connection.companyId,
          orderId: saved.id,
          externalRefundId: refund.externalRefundId,
          status: refund.status,
          amount: new Prisma.Decimal(refund.amount).abs(),
          reason: refund.reason,
          refundedAt: refund.refundedAt,
        })),
      });
    }

    const feeAmounts = keepExistingFees
      ? [existingFee]
      : order.fees.map((fee) => fee.amount);
    const refundAmounts = keepExistingRefunds
      ? [existingRefund]
      : order.refunds.map((refund) => refund.amount);
    const totals = calculateProfit({
      itemGrossSales,
      sellerDiscount: resolvedOrderDiscount(order, 'sellerDiscount'),
      platformDiscount: resolvedOrderDiscount(order, 'platformDiscount'),
      refunds: refundAmounts,
      fees: feeAmounts,
      sellerShippingCost,
      reimbursement: order.reimbursement,
      costOfGoods,
    });
    await tx.marketplaceOrder.update({
      where: { id: saved.id },
      data: {
        grossSales: totals.grossSales,
        sellerDiscount: totals.sellerDiscount,
        platformDiscount: totals.platformDiscount,
        refundAmount: totals.refundAmount,
        marketplaceFee: totals.marketplaceFee,
        sellerShippingCost: totals.sellerShippingCost,
        reimbursement: totals.reimbursement,
        netRevenue: totals.netRevenue,
        costOfGoods: totals.costOfGoods,
        profitBeforeAds: totals.profitBeforeAds,
      },
    });
  });
  return existing ? 'updated' : 'created';
}

async function upsertSettlement(connection: MarketplaceConnection, settlement: NormalizedSettlement) {
  const key = {
    connectionId_externalSettlementId: {
      connectionId: connection.id,
      externalSettlementId: settlement.externalSettlementId,
    },
  };
  const existing = await prisma.marketplaceSettlement.findUnique({ where: key, select: { id: true } });
  await prisma.marketplaceSettlement.upsert({
    where: key,
    create: {
      companyId: connection.companyId,
      connectionId: connection.id,
      externalSettlementId: settlement.externalSettlementId,
      externalOrderId: settlement.externalOrderId,
      status: settlement.status,
      currency: settlement.currency,
      grossAmount: new Prisma.Decimal(settlement.grossAmount),
      feeAmount: new Prisma.Decimal(settlement.feeAmount).abs(),
      refundAmount: new Prisma.Decimal(settlement.refundAmount).abs(),
      netAmount: new Prisma.Decimal(settlement.netAmount),
      periodStart: settlement.periodStart,
      periodEnd: settlement.periodEnd,
      settledAt: settlement.settledAt,
      rawPayloadHash: sha256(JSON.stringify(settlement.rawPayload)),
    },
    update: {
      externalOrderId: settlement.externalOrderId,
      status: settlement.status,
      grossAmount: new Prisma.Decimal(settlement.grossAmount),
      feeAmount: new Prisma.Decimal(settlement.feeAmount).abs(),
      refundAmount: new Prisma.Decimal(settlement.refundAmount).abs(),
      netAmount: new Prisma.Decimal(settlement.netAmount),
      periodStart: settlement.periodStart,
      periodEnd: settlement.periodEnd,
      settledAt: settlement.settledAt,
      rawPayloadHash: sha256(JSON.stringify(settlement.rawPayload)),
    },
  });
  if (settlement.externalOrderId) {
    const order = await prisma.marketplaceOrder.findUnique({
      where: {
        connectionId_externalOrderId: {
          connectionId: connection.id,
          externalOrderId: settlement.externalOrderId,
        },
      },
      select: { id: true, costOfGoods: true },
    });
    if (order) {
      const feeAmount = new Prisma.Decimal(settlement.feeAmount).abs();
      const refundAmount = new Prisma.Decimal(settlement.refundAmount).abs();
      const netRevenue = new Prisma.Decimal(settlement.netAmount);
      // Statement-list fee_amount is often thinner than order statement_transactions.
      // Never overwrite a richer marketplaceFee captured from per-order Finance sync.
      const existingOrder = await prisma.marketplaceOrder.findUnique({
        where: { id: order.id },
        select: { marketplaceFee: true },
      });
      const existingFee = existingOrder?.marketplaceFee ?? new Prisma.Decimal(0);
      const marketplaceFee = existingFee.greaterThan(feeAmount) ? existingFee : feeAmount;
      await prisma.marketplaceOrder.update({
        where: { id: order.id },
        data: {
          marketplaceFee,
          refundAmount,
          netRevenue,
          profitBeforeAds: netRevenue.minus(order.costOfGoods),
        },
      });
      if (existingFee.lessThanOrEqualTo(0) && feeAmount.greaterThan(0)) {
        await prisma.marketplaceFee.upsert({
          where: {
            orderId_type_externalId: {
              orderId: order.id,
              type: 'SETTLEMENT',
              externalId: settlement.externalSettlementId,
            },
          },
          create: {
            companyId: connection.companyId,
            orderId: order.id,
            externalId: settlement.externalSettlementId,
            type: 'SETTLEMENT',
            label: 'Biaya marketplace pada settlement',
            amount: feeAmount,
          },
          update: { amount: feeAmount },
        });
      }
    }
  }
  return existing ? 'updated' : 'created';
}

async function upsertAds(connection: MarketplaceConnection, campaign: NormalizedAdCampaign) {
  const product = campaign.externalProductId
    ? await prisma.marketplaceProduct.findFirst({
        where: {
          connectionId: connection.id,
          externalProductId: campaign.externalProductId,
          ...(campaign.externalSku ? { externalSku: campaign.externalSku } : {}),
        },
        select: { id: true },
      })
    : null;
  const existing = await prisma.marketplaceAdCampaign.findUnique({
    where: {
      connectionId_externalCampaignId: {
        connectionId: connection.id,
        externalCampaignId: campaign.externalCampaignId,
      },
    },
    select: { id: true },
  });
  const saved = await prisma.marketplaceAdCampaign.upsert({
    where: {
      connectionId_externalCampaignId: {
        connectionId: connection.id,
        externalCampaignId: campaign.externalCampaignId,
      },
    },
    create: {
      companyId: connection.companyId,
      connectionId: connection.id,
      marketplaceProductId: product?.id,
      externalCampaignId: campaign.externalCampaignId,
      name: campaign.name,
      campaignType: campaign.campaignType,
      status: campaign.status,
    },
    update: {
      marketplaceProductId: product?.id,
      name: campaign.name,
      campaignType: campaign.campaignType,
      status: campaign.status,
    },
  });
  for (const metric of campaign.metrics) {
    await prisma.marketplaceAdMetric.upsert({
      where: { campaignId_date: { campaignId: saved.id, date: metric.date } },
      create: {
        companyId: connection.companyId,
        campaignId: saved.id,
        ...metric,
        spend: new Prisma.Decimal(metric.spend),
        attributedSales: new Prisma.Decimal(metric.attributedSales),
      },
      update: {
        impressions: metric.impressions,
        clicks: metric.clicks,
        orders: metric.orders,
        unitsSold: metric.unitsSold,
        spend: new Prisma.Decimal(metric.spend),
        attributedSales: new Prisma.Decimal(metric.attributedSales),
      },
    });
  }
  return existing ? 'updated' : 'created';
}

async function syncPages<T>(
  fetchPage: (cursor?: string) => Promise<{ items: T[]; nextCursor?: string }>,
  apply: (item: T) => Promise<'created' | 'updated'>,
  maxPages = MAX_PAGES_PER_RUN,
  initialCursor?: string,
  applyConcurrency = 1,
  afterPage?: (items: T[]) => Promise<void>
): Promise<SyncResult> {
  const counters = emptyCounters();
  let cursor = initialCursor;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchPage(cursor);
    counters.fetched += result.items.length;
    for (let start = 0; start < result.items.length; start += applyConcurrency) {
      const outcomes = await Promise.all(
        result.items.slice(start, start + applyConcurrency).map((item) => apply(item))
      );
      for (const outcome of outcomes) {
        counters[outcome] += 1;
      }
    }
    await afterPage?.(result.items);
    if (!result.nextCursor || result.nextCursor === cursor) {
      return { ...counters, hasMore: false };
    }
    cursor = result.nextCursor;
    if (page === maxPages - 1) {
      return { ...counters, hasMore: true, nextCursor: cursor };
    }
  }
  return { ...counters, hasMore: false };
}

export async function syncMarketplaceConnection(input: {
  companyId: string;
  connectionId: string;
  resource: MarketplaceSyncResource;
  trigger: 'MANUAL' | 'CRON' | 'WEBHOOK';
  from?: Date;
  to?: Date;
  cursor?: string;
  orderIds?: string[];
}): Promise<SyncResult> {
  const connection = await prisma.marketplaceConnection.findFirst({
    where: {
      id: input.connectionId,
      companyId: input.companyId,
      status: { in: ['ACTIVE', 'ERROR'] },
    },
  });
  if (!connection) throw new Error('Koneksi marketplace aktif tidak ditemukan');

  const lockId = randomUUID();
  const staleLockBefore = new Date(Date.now() - 10 * 60 * 1000);
  const acquired = await prisma.marketplaceConnection.updateMany({
    where: {
      id: connection.id,
      OR: [{ syncLockedAt: null }, { syncLockedAt: { lt: staleLockBefore } }],
    },
    data: { syncLockedAt: new Date(), syncLockId: lockId },
  });
  if (acquired.count !== 1) {
    throw new Error('Koneksi ini sedang menjalankan sinkronisasi. Tunggu hingga proses selesai.');
  }

  const log = await prisma.marketplaceSyncLog.create({
    data: {
      companyId: input.companyId,
      connectionId: input.connectionId,
      resource: input.resource,
      trigger: input.trigger,
    },
  });
  const provider = marketplaceProvider(connection.platform);
  const backfillFrom = new Date(Date.now() - BACKFILL_DAYS * 24 * 60 * 60 * 1000);
  const orderFrom = input.from ?? connection.lastOrderSyncAt ?? backfillFrom;
  const financeFrom = input.from ?? connection.lastFinanceSyncAt ?? backfillFrom;
  const adsFrom = input.from ?? connection.lastAdsSyncAt ?? backfillFrom;
  const to = input.to ?? new Date();

  try {
    const credentials: MarketplaceCredentials = await usableCredentials(connection);
    let result: SyncResult;

    if (input.resource === 'ORDERS') {
      if (input.orderIds?.length) {
        const knownFinanceOrderIds = await orderIdsWithSavedFinance(connection, orderFrom, to);
        result = await syncPages(
          (cursor) =>
            provider.listOrders({
              credentials,
              cursor,
              from: orderFrom,
              to,
              orderIds: input.orderIds,
              skipPerOrderFinanceOrderIds: knownFinanceOrderIds,
            }),
          (item) => upsertOrder(connection, item),
          MAX_PAGES_PER_RUN,
          input.cursor,
          SYNC_WRITE_CONCURRENCY
        );
      } else {
        result = { ...emptyCounters(), hasMore: false };
        let chunkStart = orderFrom;
        let chunks = 0;
        let cursor = input.cursor;
        while (chunkStart < to && chunks < MAX_DATE_CHUNKS_PER_RUN) {
          const chunkEnd = new Date(
            Math.min(to.getTime(), addDays(chunkStart, DATE_CHUNK_DAYS).getTime())
          );
          const knownFinanceOrderIds = await orderIdsWithSavedFinance(
            connection,
            chunkStart,
            chunkEnd
          );
          const chunk = await syncPages(
            (cursor) =>
              provider.listOrders({
                credentials,
                cursor,
                from: chunkStart,
                to: chunkEnd,
                skipPerOrderFinanceOrderIds: knownFinanceOrderIds,
              }),
            (item) => upsertOrder(connection, item),
            MAX_PAGES_PER_RUN,
            cursor,
            SYNC_WRITE_CONCURRENCY
          );
          mergeCounters(result, chunk);
          if (chunk.hasMore) {
            result.hasMore = true;
            result.nextCursor = chunk.nextCursor;
            break;
          }
          await prisma.marketplaceConnection.update({
            where: { id: connection.id },
            data: { lastOrderSyncAt: chunkEnd, lastSyncError: null, status: 'ACTIVE' },
          });
          chunkStart = chunkEnd;
          cursor = undefined;
          chunks += 1;
        }
        if (chunkStart < to && !result.nextCursor) {
          result.hasMore = true;
          result.nextFrom = chunkStart.toISOString();
        } else {
          result.hasMore = result.hasMore || false;
        }
      }
    } else if (input.resource === 'PRODUCTS') {
      const createdVariants = new Set<string>();
      const activeProductKeys = new Set<string>();
      result = await syncPages(
        async (cursor) => {
          const page = await provider.listProducts({ credentials, cursor });
          const items = page.items.filter(isActiveMarketplaceProduct);
          for (const product of items) activeProductKeys.add(catalogVariantKey(product));
          return { ...page, items };
        },
        (item) => upsertProduct(connection, item, createdVariants),
        MAX_PAGES_PER_RUN,
        input.cursor,
        SYNC_WRITE_CONCURRENCY,
        (items) => reconcileProductVariants(connection, items, createdVariants)
      );
      // A resumed request only sees its own page range, so only a one-request full catalog
      // scan can safely retire products that no longer appear as active.
      if (!input.cursor && !result.hasMore) {
        await archiveProductsOutsideActiveCatalog(connection, activeProductKeys);
      }
      // Relink existing order lines to refreshed SKU catalog for correct HPP.
      const catalog = await prisma.marketplaceProduct.findMany({
        where: { connectionId: connection.id },
        select: { id: true, externalSku: true, externalProductId: true },
      });
      for (let start = 0; start < catalog.length; start += SYNC_WRITE_CONCURRENCY) {
        await Promise.all(
          catalog.slice(start, start + SYNC_WRITE_CONCURRENCY).map((product) =>
            prisma.marketplaceOrderItem.updateMany({
              where: {
                companyId: connection.companyId,
                order: { connectionId: connection.id },
                OR: [
                  { externalSku: product.externalSku },
                  {
                    externalProductId: product.externalProductId,
                    externalSku: product.externalSku,
                  },
                ],
              },
              data: { marketplaceProductId: product.id },
            })
          )
        );
      }
    } else if (input.resource === 'FINANCE') {
      try {
        result = { ...emptyCounters(), hasMore: false };
        let chunkStart = financeFrom;
        let chunks = 0;
        let cursor = input.cursor;
        while (chunkStart < to && chunks < MAX_FINANCE_CHUNKS_PER_RUN) {
          const chunkEnd = new Date(
            Math.min(to.getTime(), addDays(chunkStart, DATE_CHUNK_DAYS).getTime())
          );
          const chunk = await syncPages(
            (cursor) =>
              provider.listSettlements({
                credentials,
                cursor,
                from: chunkStart,
                to: chunkEnd,
            }),
            (item) => upsertSettlement(connection, item),
            3,
            cursor
          );
          mergeCounters(result, chunk);
          if (chunk.hasMore) {
            result.hasMore = true;
            result.nextCursor = chunk.nextCursor;
            break;
          }
          await prisma.marketplaceConnection.update({
            where: { id: connection.id },
            data: { lastFinanceSyncAt: chunkEnd, lastSyncError: null, status: 'ACTIVE' },
          });
          chunkStart = chunkEnd;
          cursor = undefined;
          chunks += 1;
        }
        if (chunkStart < to && !result.nextCursor) {
          result.hasMore = true;
          result.nextFrom = chunkStart.toISOString();
        } else {
          result.hasMore = result.hasMore || false;
        }
      } catch (financeError) {
        const warning =
          financeError instanceof Error
            ? financeError.message
            : 'Sinkron keuangan gagal';
        await prisma.marketplaceSyncLog.update({
          where: { id: log.id },
          data: {
            status: 'FAILED',
            errorMessage: warning.slice(0, 1000),
            finishedAt: new Date(),
          },
        });
        // Keep connection usable for orders/products; finance is optional enrichment.
        await prisma.marketplaceConnection.update({
          where: { id: connection.id },
          data: {
            status: 'ACTIVE',
            lastSyncError: `Keuangan: ${warning}`.slice(0, 1000),
          },
        });
        return { ...emptyCounters(), hasMore: false, warning };
      }
    } else {
      result = await syncPages(
        (cursor) => provider.listAds({ credentials, cursor, from: adsFrom, to }),
        (item) => upsertAds(connection, item),
        MAX_PAGES_PER_RUN,
        input.cursor,
        SYNC_WRITE_CONCURRENCY
      );
      if (!result.hasMore) {
        await prisma.marketplaceConnection.update({
          where: { id: connection.id },
          data: { lastAdsSyncAt: to },
        });
      }
    }

    await prisma.marketplaceSyncLog.update({
      where: { id: log.id },
      data: {
        fetched: result.fetched,
        created: result.created,
        updated: result.updated,
        status: 'SUCCESS',
        finishedAt: new Date(),
      },
    });
    await prisma.marketplaceConnection.update({
      where: { id: connection.id },
      data: { lastSyncError: null, status: 'ACTIVE' },
    });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Sinkronisasi marketplace gagal';
    // Do not open another transaction while handling a transaction/pool error.
    // Best-effort metadata writes must never hide the original sync failure.
    try {
      await prisma.marketplaceSyncLog.update({
        where: { id: log.id },
        data: { status: 'FAILED', errorMessage: message.slice(0, 1000), finishedAt: new Date() },
      });
    } catch (logError) {
      console.error('Gagal mencatat kegagalan sinkronisasi marketplace', logError);
    }
    try {
      await prisma.marketplaceConnection.update({
        where: { id: connection.id },
        data: { status: 'ERROR', lastSyncError: message.slice(0, 1000) },
      });
    } catch (connectionError) {
      console.error('Gagal memperbarui status koneksi marketplace', connectionError);
    }
    throw error;
  } finally {
    await prisma.marketplaceConnection.updateMany({
      where: { id: connection.id, syncLockId: lockId },
      data: { syncLockedAt: null, syncLockId: null },
    });
    await invalidateCompanyDependencies(input.companyId, ['marketplace-data']);
  }
}

export async function syncAllMarketplaceConnections() {
  const connections = await prisma.marketplaceConnection.findMany({ where: { status: 'ACTIVE' } });
  const results = [];
  for (const connection of connections) {
    for (const resource of ['PRODUCTS', 'ORDERS', 'FINANCE', 'ADS'] as const) {
      try {
        let guard = 0;
        let last: SyncResult | undefined;
        let nextFrom: Date | undefined;
        let nextCursor: string | undefined;
        do {
          last = await syncMarketplaceConnection({
            companyId: connection.companyId,
            connectionId: connection.id,
            resource,
            trigger: 'CRON',
            from: nextFrom,
            cursor: nextCursor,
          });
          nextFrom = last.nextFrom ? new Date(last.nextFrom) : undefined;
          nextCursor = last.nextCursor;
          if (last.hasMore && !nextFrom && !nextCursor) {
            throw new Error('Sinkronisasi memiliki data lanjutan tanpa cursor yang valid');
          }
          guard += 1;
        } while (last.hasMore && guard < 30);
        results.push({
          connectionId: connection.id,
          resource,
          ok: true,
          result: last,
        });
      } catch (error) {
        results.push({
          connectionId: connection.id,
          resource,
          ok: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }
  }
  return results;
}
