import 'server-only';
import { createHash } from 'node:crypto';
import type {
  MarketplaceCredentials,
  MarketplaceProvider,
  NormalizedAdCampaign,
  NormalizedOrder,
  NormalizedProduct,
  NormalizedSettlement,
  OAuthTokenResult,
} from '@/lib/marketplace/types';
import { expectMarketplaceJson, marketplaceFetch } from '@/lib/marketplace/http';
import { safeHexEqual } from '@/lib/marketplace/crypto';
import {
  signTikTokShopRequest,
  signTikTokShopWebhook,
  signTikTokShopWebhookRaw,
} from './signing';

type JsonObject = Record<string, unknown>;
const object = (value: unknown): JsonObject =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, fallback = '') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
const amount = (value: unknown) => text(value, '0');
const imageUrl = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    if (!value) return undefined;
    if (value.startsWith('http://') || value.startsWith('https://')) return value;
    return undefined;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      const url = imageUrl(entry);
      if (url) return url;
    }
    return undefined;
  }
  if (!value || typeof value !== 'object') return undefined;
  const image = object(value);
  return imageUrl(
    image.url_list
      ?? image.urls
      ?? image.url
      ?? image.thumb_url
      ?? image.thumb_urls
      ?? image.image_url
      ?? image.image_url_list
  );
};
const dateFromValue = (value: unknown) => {
  if (!value) return undefined;
  const numeric = Number(value);
  const date = Number.isFinite(numeric)
    ? new Date(numeric > 10_000_000_000 ? numeric : numeric * 1000)
    : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date;
};

function config() {
  const appKey = process.env.TIKTOK_SHOP_APP_KEY;
  const appSecret = process.env.TIKTOK_SHOP_APP_SECRET;
  if (!appKey || !appSecret) {
    throw new Error('Konfigurasi TikTok Shop Partner belum lengkap');
  }
  return {
    appKey,
    appSecret,
    serviceId: process.env.TIKTOK_SHOP_SERVICE_ID,
    apiBase: (process.env.TIKTOK_SHOP_API_BASE_URL
      || 'https://open-api.tiktokglobalshop.com').replace(/\/$/, ''),
    authorizationUrl: process.env.TIKTOK_SHOP_AUTHORIZATION_URL
      || 'https://services.tiktokshop.com/open/authorize',
    authBase: (process.env.TIKTOK_SHOP_AUTH_BASE_URL
      || 'https://auth.tiktok-shops.com').replace(/\/$/, ''),
  };
}

async function requestJson(
  path: string,
  credentials: MarketplaceCredentials,
  query: Record<string, string | number | undefined> = {},
  method: 'GET' | 'POST' = 'GET',
  body?: JsonObject,
  options: { attempts?: number; timeoutMs?: number } = {}
) {
  const { appKey, appSecret, apiBase } = config();
  const rawBody = body ? JSON.stringify(body) : '';
  const common = {
    app_key: appKey,
    timestamp: Math.floor(Date.now() / 1000),
    shop_cipher: credentials.merchantId ?? credentials.shopId,
    ...query,
  };
  const sign = signTikTokShopRequest({ appSecret, path, query: common, rawBody });
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(common)) {
    if (value !== undefined) params.set(key, String(value));
  }
  params.set('sign', sign);
  const response = await marketplaceFetch(
    `${apiBase}${path}?${params}`,
    {
      method,
      headers: {
        'x-tts-access-token': credentials.accessToken,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? rawBody : undefined,
    },
    options
  );
  const payload = await expectMarketplaceJson<JsonObject>(response);
  if (payload.code && String(payload.code) !== '0') {
    throw new Error(`TikTok Shop API: ${text(payload.message, String(payload.code))}`);
  }
  return object(payload.data);
}

async function tokenRequest(path: string, query: Record<string, string>) {
  const { appKey, appSecret, authBase } = config();
  const params = new URLSearchParams({ app_key: appKey, app_secret: appSecret, ...query });
  const payload = await expectMarketplaceJson<JsonObject>(
    await marketplaceFetch(`${authBase}${path}?${params}`)
  );
  if (payload.code && String(payload.code) !== '0') {
    throw new Error(`TikTok Shop OAuth: ${text(payload.message, String(payload.code))}`);
  }
  return object(payload.data);
}

async function authorizedShops(accessToken: string) {
  const { appKey, appSecret, apiBase } = config();
  const path = '/authorization/202309/shops';
  const query = {
    app_key: appKey,
    timestamp: Math.floor(Date.now() / 1000),
  };
  const params = new URLSearchParams(
    Object.entries(query).map(([key, value]) => [key, String(value)])
  );
  params.set('sign', signTikTokShopRequest({ appSecret, path, query }));
  const payload = await expectMarketplaceJson<JsonObject>(
    await marketplaceFetch(`${apiBase}${path}?${params}`, {
      headers: { 'x-tts-access-token': accessToken },
    })
  );
  if (payload.code && String(payload.code) !== '0') {
    throw new Error(`TikTok Shop API: ${text(payload.message, String(payload.code))}`);
  }
  return list(object(payload.data).shops ?? object(payload.data).shop_list);
}

export function normalizeTikTokShopOrder(value: unknown): NormalizedOrder {
  const row = object(value);
  const payment = object(row.payment);
  const items = list(row.line_items).map((entry, index) => {
    const item = object(entry);
    const original = amount(item.original_price ?? item.sale_price ?? item.sku_sale_price);
    const sale = amount(item.sale_price ?? item.sku_sale_price ?? original);
    const quantity = amount(item.quantity ?? 1);
    const sellerSku = text(item.seller_sku);
    const skuId = text(item.sku_id);
    return {
      externalItemId: text(item.id ?? item.line_item_id ?? item.sku_id, String(index)),
      externalProductId: text(item.product_id) || undefined,
      externalSku: sellerSku || text(item.sku_name) || skuId || undefined,
      externalSkuId: skuId || undefined,
      name: text(item.product_name ?? item.display_name, 'Produk TikTok Shop'),
      quantity,
      unitPrice: original,
      sellerDiscount: amount(item.seller_discount),
      platformDiscount: amount(item.platform_discount),
      lineTotal: String(Number(sale) * Number(quantity)),
    };
  });
  return {
    externalOrderId: text(row.id ?? row.order_id),
    orderNumber: text(row.id ?? row.order_id) || undefined,
    status: text(row.status, 'UNKNOWN'),
    currency: text(payment.currency, 'IDR'),
    orderedAt: dateFromValue(row.create_time) ?? new Date(),
    paidAt: dateFromValue(row.paid_time),
    completedAt: dateFromValue(row.completed_time),
    sellerDiscount: amount(payment.seller_discount),
    platformDiscount: amount(payment.platform_discount),
    sellerShippingCost: amount(payment.seller_shipping_fee),
    reimbursement: amount(payment.shipping_fee_cofunded_discount),
    buyerAlias: text(object(row.recipient_address).name) || undefined,
    sourceUpdatedAt: dateFromValue(row.update_time),
    rawPayload: row,
    items,
    fees: [],
    refunds: [],
  };
}

function normalizeProduct(value: unknown): NormalizedProduct[] {
  const row = object(value);
  const skus = list(row.skus);
  const productThumbnail = imageUrl(row.main_images ?? row.images);
  const title = text(row.title, 'Produk TikTok Shop');
  if (skus.length === 0) {
    return [{
      externalProductId: text(row.id ?? row.product_id),
      externalSku: text(row.seller_sku) || text(row.id ?? row.product_id),
      name: title,
      thumbnailUrl: productThumbnail,
      status: text(row.status, 'ACTIVE'),
    }];
  }
  return skus.map((entry) => {
    const sku = object(entry);
    const skuLabel = text(sku.seller_sku) || text(sku.sku_name) || text(sku.id);
    const variantLabel = text(sku.sku_name) || text(sku.seller_sku);
    const skuThumbnail = imageUrl(
      sku.image
        ?? sku.images
        ?? list(sku.sales_attributes).map((attribute) => object(attribute).sku_img)
    );
    return {
      externalProductId: text(row.id ?? row.product_id),
      // Prefer seller-facing SKU so order line items can match HPP rows.
      externalSku: skuLabel,
      name: variantLabel ? `${title} - ${variantLabel}` : title,
      thumbnailUrl: skuThumbnail ?? productThumbnail,
      status: text(row.status, 'ACTIVE'),
    };
  });
}

function normalizeSettlement(value: unknown): NormalizedSettlement {
  const row = object(value);
  return {
    externalSettlementId: text(row.id ?? row.statement_id ?? row.transaction_id),
    externalOrderId: text(row.order_id) || undefined,
    status: text(row.status, 'UNKNOWN'),
    currency: text(row.currency, 'IDR'),
    grossAmount: amount(row.revenue_amount ?? row.order_amount),
    feeAmount: amount(row.fee_amount),
    refundAmount: amount(row.refund_amount),
    netAmount: amount(row.settlement_amount ?? row.net_amount),
    periodStart: dateFromValue(row.statement_time_range_from),
    periodEnd: dateFromValue(row.statement_time_range_to),
    settledAt: dateFromValue(row.settlement_time),
    rawPayload: row,
  };
}

async function tokenResult(data: JsonObject, shops: unknown[]): Promise<OAuthTokenResult> {
  const firstShop = object(shops[0]);
  const shopId = text(firstShop.id ?? firstShop.shop_id ?? data.shop_id);
  const shopCipher = text(firstShop.cipher ?? firstShop.shop_cipher ?? data.shop_cipher);
  const credentials: MarketplaceCredentials = {
    accessToken: text(data.access_token),
    refreshToken: text(data.refresh_token) || undefined,
    shopId,
    merchantId: shopCipher || undefined,
  };
  if (!credentials.accessToken || !credentials.shopId) {
    throw new Error('Respons otorisasi TikTok Shop tidak memuat token/shop');
  }
  return {
    credentials,
    shopName: text(
      firstShop.name ?? firstShop.shop_name ?? data.seller_name,
      `TikTok Shop ${shopId}`
    ),
    region: text(firstShop.region ?? data.seller_base_region) || undefined,
    currency: text(firstShop.currency, 'IDR'),
    accessTokenExpiresAt: dateFromValue(data.access_token_expire_in),
    refreshTokenExpiresAt: dateFromValue(data.refresh_token_expire_in),
  };
}

export const tiktokShopProvider: MarketplaceProvider = {
  platform: 'TIKTOK_SHOP',

  buildAuthorizationUrl({ redirectUri, state }) {
    void redirectUri;
    const { authorizationUrl, serviceId } = config();
    if (!serviceId) throw new Error('TIKTOK_SHOP_SERVICE_ID belum dikonfigurasi');
    const url = new URL(authorizationUrl);
    url.searchParams.set('service_id', serviceId);
    url.searchParams.set('state', state);
    return url.toString();
  },

  async exchangeAuthorizationCode({ code }) {
    const data = await tokenRequest('/api/v2/token/get', {
      auth_code: code,
      grant_type: 'authorized_code',
    });
    return tokenResult(data, await authorizedShops(text(data.access_token)));
  },

  async refreshCredentials(credentials) {
    if (!credentials.refreshToken) throw new Error('Refresh token TikTok Shop tidak tersedia');
    const data = await tokenRequest('/api/v2/token/refresh', {
      refresh_token: credentials.refreshToken,
      grant_type: 'refresh_token',
    });
    return tokenResult(data, [
      {
        id: credentials.shopId,
        cipher: credentials.merchantId,
      },
    ]);
  },

  async listOrders({ credentials, cursor, from, to, orderIds }) {
    const data = await requestJson(
      '/order/202309/orders/search',
      credentials,
      {
        page_size: 50,
        page_token: cursor,
      },
      'POST',
      {
        create_time_ge: Math.floor(from.getTime() / 1000),
        create_time_lt: Math.floor(to.getTime() / 1000),
        ...(orderIds?.length ? { order_ids: orderIds } : {}),
      }
    );
    return {
      items: list(data.orders).map(normalizeTikTokShopOrder),
      nextCursor: text(data.next_page_token) || undefined,
    };
  },

  async listProducts({ credentials, cursor }) {
    const data = await requestJson(
      '/product/202309/products/search',
      credentials,
      {
        page_size: 20,
        page_token: cursor,
      },
      'POST',
      { status: 'ALL' }
    );
    const summaries = list(data.products);
    const detailed = [];
    for (const entry of summaries) {
      const summary = object(entry);
      const productId = text(summary.id ?? summary.product_id);
      if (!productId) {
        detailed.push(entry);
        continue;
      }
      try {
        const detail = await requestJson(
          `/product/202309/products/${productId}`,
          credentials,
          {},
          'GET',
          undefined,
          { attempts: 1, timeoutMs: 8_000 }
        );
        detailed.push({ ...summary, ...detail, skus: list(detail.skus).length ? detail.skus : summary.skus });
      } catch {
        detailed.push(entry);
      }
    }
    return {
      items: detailed.flatMap(normalizeProduct),
      nextCursor: text(data.next_page_token) || undefined,
    };
  },

  async listSettlements({ credentials, cursor, from, to }) {
    // Get Statements requires sort_field; keep the call short to avoid proxy 502s.
    const data = await requestJson(
      '/finance/202309/statements',
      credentials,
      {
        page_size: 20,
        page_token: cursor,
        sort_field: 'statement_time',
        sort_order: 'ASC',
        statement_time_ge: Math.floor(from.getTime() / 1000),
        statement_time_lt: Math.floor(to.getTime() / 1000),
      },
      'GET',
      undefined,
      { attempts: 1, timeoutMs: 8_000 }
    );
    return {
      items: list(data.statements).map(normalizeSettlement),
      nextCursor: text(data.next_page_token) || undefined,
    };
  },

  async listAds({ credentials, cursor, from, to }) {
    const reportPath = process.env.TIKTOK_SHOP_ADS_REPORT_PATH;
    if (!reportPath) return { items: [] };
    const data = await requestJson(reportPath, credentials, {
      page_size: 50,
      page_token: cursor,
      start_date: from.toISOString().slice(0, 10),
      end_date: to.toISOString().slice(0, 10),
    });
    const campaigns: NormalizedAdCampaign[] = list(data.campaigns).map((entry) => {
      const row = object(entry);
      return {
        externalCampaignId: text(row.campaign_id),
        externalProductId: text(row.product_id) || undefined,
        name: text(row.campaign_name, 'TikTok Shop Ads'),
        campaignType: text(row.campaign_type) || undefined,
        status: text(row.status, 'UNKNOWN'),
        metrics: list(row.metrics).map((entryMetric) => {
          const metric = object(entryMetric);
          return {
            date: new Date(text(metric.date)),
            impressions: Number(metric.impressions || 0),
            clicks: Number(metric.clicks || 0),
            orders: Number(metric.orders || 0),
            unitsSold: Number(metric.units_sold || 0),
            spend: amount(metric.spend),
            attributedSales: amount(metric.attributed_sales ?? metric.gmv),
          };
        }),
      };
    });
    return { items: campaigns, nextCursor: text(data.next_page_token) || undefined };
  },

  verifyWebhook(rawBody, signature) {
    const { appKey, appSecret } = config();
    return (
      safeHexEqual(signTikTokShopWebhook(rawBody, appKey, appSecret), signature) ||
      safeHexEqual(signTikTokShopWebhookRaw(rawBody, appSecret), signature)
    );
  },

  parseWebhook(rawBody) {
    const payload = object(JSON.parse(rawBody));
    const rawData = typeof payload.data === 'string' ? JSON.parse(payload.data) : payload.data;
    const data = object(rawData);
    const eventId = text(payload.event_id ?? payload.id ?? payload.tts_notification_id)
      || createHash('sha256').update([
        text(payload.type ?? payload.event_type),
        text(payload.shop_id ?? payload.shop_cipher),
        text(payload.timestamp),
        rawBody,
      ].join(':')).digest('hex');
    const rawEventType = text(payload.event_type ?? payload.type).toUpperCase();
    const eventType =
      rawEventType === '1'
        ? 'ORDER_STATUS_CHANGE'
        : rawEventType === '11'
          ? 'CANCELLATION_STATUS_CHANGE'
          : rawEventType === '12'
            ? 'RETURN_STATUS_CHANGE'
            : rawEventType;
    return {
      eventId,
      eventType: eventType || undefined,
      externalShopId: text(payload.shop_id ?? payload.shop_cipher) || undefined,
      orderId: text(data.order_id ?? data.id) || undefined,
    };
  },
};
