import 'server-only';
import type {
  MarketplaceCredentials,
  MarketplaceProvider,
  NormalizedAdCampaign,
  NormalizedOrder,
  NormalizedProduct,
  NormalizedSettlement,
  OAuthTokenResult,
  PageResult,
} from '@/lib/marketplace/types';
import { expectMarketplaceJson, marketplaceFetch } from '@/lib/marketplace/http';
import { safeHexEqual } from '@/lib/marketplace/crypto';
import { signShopeeRequest, signShopeeWebhook } from './signing';
import { extractMarketplaceThumbnail } from '@/lib/marketplace/thumbnail';

type JsonObject = Record<string, unknown>;

const object = (value: unknown): JsonObject =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, fallback = '') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
const amount = (value: unknown) => text(value, '0');
const sumAmounts = (...values: unknown[]) => {
  const total = values.reduce<number>((sum, value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? sum + Math.abs(parsed) : sum;
  }, 0);
  return String(Math.round((total + Number.EPSILON) * 100) / 100);
};
const isTruthy = (value: unknown) =>
  value === true || value === 1 || value === '1' || value === 'true' || value === 'TRUE';
const looksLikeCod = (value: unknown) => {
  const label = text(value).trim().toUpperCase();
  return label === 'COD' || label.includes('CASH ON DELIVERY') || label.includes('BAYAR DI TEMPAT');
};
const imageUrl = (value: unknown): string | undefined => extractMarketplaceThumbnail(value);
const dateFromSeconds = (value: unknown) => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : undefined;
};

function config() {
  const partnerId = process.env.SHOPEE_PARTNER_ID;
  const partnerKey = process.env.SHOPEE_PARTNER_KEY;
  if (!partnerId || !partnerKey) throw new Error('Kredensial Shopee Partner belum dikonfigurasi');
  return {
    partnerId,
    partnerKey,
    apiBase: (process.env.SHOPEE_API_BASE_URL || 'https://partner.shopeemobile.com').replace(/\/$/, ''),
  };
}

function signedUrl(
  path: string,
  query: Record<string, string | number | undefined>,
  credentials?: MarketplaceCredentials
) {
  const { partnerId, partnerKey, apiBase } = config();
  const timestamp = Math.floor(Date.now() / 1000);
  const sign = signShopeeRequest({
    partnerId,
    partnerKey,
    path,
    timestamp,
    accessToken: credentials?.accessToken,
    shopId: credentials?.shopId,
  });
  const params = new URLSearchParams({
    partner_id: partnerId,
    timestamp: String(timestamp),
    sign,
  });
  if (credentials) {
    params.set('access_token', credentials.accessToken);
    params.set('shop_id', credentials.shopId);
  }
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return `${apiBase}${path}?${params}`;
}

async function getJson(path: string, credentials: MarketplaceCredentials, query: Record<string, string | number | undefined>) {
  return expectMarketplaceJson<JsonObject>(
    await marketplaceFetch(signedUrl(path, query, credentials))
  );
}

async function postJson(
  path: string,
  body: JsonObject,
  credentials?: MarketplaceCredentials
) {
  return expectMarketplaceJson<JsonObject>(
    await marketplaceFetch(signedUrl(path, {}, credentials), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  );
}

function unwrapResponse(payload: JsonObject) {
  if (payload.error) throw new Error(`Shopee API: ${text(payload.message, text(payload.error))}`);
  // Shop endpoints use { response: {...} }, while the auth token endpoints
  // return their token fields at the root of the JSON response.
  const response = payload.response;
  return response && typeof response === 'object' && !Array.isArray(response)
    ? (response as JsonObject)
    : payload;
}

export function normalizeShopeeOrder(value: unknown): NormalizedOrder {
  const row = object(value);
  const items = list(row.item_list).map((entry, index) => {
    const item = object(entry);
    const original = amount(item.model_original_price ?? item.original_price);
    const discounted = amount(item.model_discounted_price ?? item.discounted_price ?? original);
    const quantity = amount(item.model_quantity_purchased ?? item.quantity ?? 1);
    return {
      externalItemId: text(item.order_item_id ?? item.model_id ?? item.item_id, String(index)),
      externalProductId: text(item.item_id) || undefined,
      externalSku: text(item.model_sku) || text(item.item_sku) || text(item.model_name) || undefined,
      externalSkuId: text(item.model_id) || undefined,
      name: text(item.item_name, 'Produk Shopee'),
      quantity,
      unitPrice: original,
      sellerDiscount: String(Math.max(0, Number(original) - Number(discounted)) * Number(quantity)),
      platformDiscount: '0',
      lineTotal: String(Number(discounted) * Number(quantity)),
    };
  });
  return {
    externalOrderId: text(row.order_sn),
    orderNumber: text(row.order_sn) || undefined,
    status: text(row.order_status, 'UNKNOWN'),
    currency: text(row.currency, 'IDR'),
    orderedAt: dateFromSeconds(row.create_time) ?? new Date(),
    paidAt: dateFromSeconds(row.pay_time),
    completedAt: dateFromSeconds(row.completed_time),
    sellerDiscount: amount(row.seller_discount),
    platformDiscount: amount(row.shopee_discount),
    sellerShippingCost: amount(row.actual_shipping_fee_confirmed ? row.actual_shipping_fee : 0),
    reimbursement: amount(row.shipping_reimbursement),
    isCod: isTruthy(row.cod) || looksLikeCod(row.payment_method),
    buyerAlias: text(row.buyer_username ?? row.buyer_user_id) || undefined,
    sourceUpdatedAt: dateFromSeconds(row.update_time),
    rawPayload: row,
    items,
    fees: [],
    refunds: [],
  };
}

export function normalizeShopeeSettlement(value: unknown): NormalizedSettlement {
  const row = object(value);
  const income = object(row.order_income ?? row);
  return {
    externalSettlementId: text(row.escrow_release_id ?? row.order_sn),
    externalOrderId: text(row.order_sn) || undefined,
    status: text(row.status, 'COMPLETED'),
    currency: text(row.currency, 'IDR'),
    grossAmount: amount(income.order_original_price ?? income.buyer_total_amount),
    // Shopee escrow exposes these as separate deductions. Nullish coalescing
    // here would silently drop service/transaction fees whenever commission
    // exists, understating both total biaya and laba.
    feeAmount: sumAmounts(
      income.commission_fee,
      income.service_fee,
      income.seller_transaction_fee
    ),
    refundAmount: amount(income.refund_amount),
    netAmount: amount(income.escrow_amount ?? income.seller_total_amount),
    settledAt: dateFromSeconds(row.release_time ?? row.settlement_time),
    rawPayload: row,
  };
}

async function exchangeToken(body: JsonObject): Promise<OAuthTokenResult> {
  const payload = unwrapResponse(await postJson('/api/v2/auth/token/get', body));
  const credentials: MarketplaceCredentials = {
    accessToken: text(payload.access_token),
    refreshToken: text(payload.refresh_token) || undefined,
    shopId: text(payload.shop_id ?? body.shop_id),
  };
  if (!credentials.accessToken || !credentials.shopId) {
    throw new Error('Respons otorisasi Shopee tidak memuat token/shop_id');
  }
  const shop = unwrapResponse(await getJson('/api/v2/shop/get_shop_info', credentials, {}));
  return {
    credentials,
    shopName: text(shop.shop_name, `Shopee ${credentials.shopId}`),
    region: text(shop.region) || undefined,
    currency: text(shop.currency, 'IDR'),
    accessTokenExpiresAt: new Date(Date.now() + Number(payload.expire_in || 14_400) * 1000),
    refreshTokenExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  };
}

export const shopeeProvider: MarketplaceProvider = {
  platform: 'SHOPEE',

  buildAuthorizationUrl({ redirectUri, state }) {
    const path = '/api/v2/shop/auth_partner';
    // Shopee only returns `code` and `shop_id` to the registered redirect URL.
    // Put our CSRF state on that URL so it survives the authorization round-trip.
    const callbackUrl = new URL(redirectUri);
    callbackUrl.searchParams.set('state', state);
    return signedUrl(path, { redirect: callbackUrl.toString() });
  },

  exchangeAuthorizationCode({ code, shopId }) {
    const { partnerId } = config();
    if (!shopId) throw new Error('Shopee callback tidak memuat shop_id');
    return exchangeToken({ code, shop_id: Number(shopId), partner_id: Number(partnerId) });
  },

  async refreshCredentials(credentials) {
    const { partnerId } = config();
    if (!credentials.refreshToken) throw new Error('Refresh token Shopee tidak tersedia');
    const payload = unwrapResponse(
      await postJson('/api/v2/auth/access_token/get', {
        refresh_token: credentials.refreshToken,
        partner_id: Number(partnerId),
        shop_id: Number(credentials.shopId),
      })
    );
    return {
      credentials: {
        ...credentials,
        accessToken: text(payload.access_token),
        refreshToken: text(payload.refresh_token) || credentials.refreshToken,
      },
      shopName: `Shopee ${credentials.shopId}`,
      accessTokenExpiresAt: new Date(Date.now() + Number(payload.expire_in || 14_400) * 1000),
      refreshTokenExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    };
  },

  async listOrders({ credentials, cursor, from, to, orderIds: requestedOrderIds }) {
    const page = requestedOrderIds?.length
      ? {}
      : unwrapResponse(
          await getJson('/api/v2/order/get_order_list', credentials, {
            time_range_field: 'update_time',
            time_from: Math.floor(from.getTime() / 1000),
            time_to: Math.floor(to.getTime() / 1000),
            page_size: 50,
            cursor,
          })
        );
    const orderIds =
      requestedOrderIds?.filter(Boolean) ??
      list(page.order_list)
        .map((entry) => text(object(entry).order_sn))
        .filter(Boolean);
    if (orderIds.length === 0) {
      return { items: [], nextCursor: text(page.next_cursor) || undefined };
    }
    const details = unwrapResponse(
      await getJson('/api/v2/order/get_order_detail', credentials, {
        order_sn_list: orderIds.join(','),
        response_optional_fields:
          'buyer_user_id,buyer_username,item_list,pay_time,completed_time,actual_shipping_fee,actual_shipping_fee_confirmed',
      })
    );
    return {
      items: list(details.order_list).map(normalizeShopeeOrder),
      nextCursor: page.more ? text(page.next_cursor) || undefined : undefined,
    };
  },

  async listProducts({ credentials, cursor }) {
    const page = unwrapResponse(
      await getJson('/api/v2/product/get_item_list', credentials, {
        offset: cursor ? Number(cursor) : 0,
        page_size: 50,
        item_status: 'NORMAL',
      })
    );
    const itemIds = list(page.item).map((entry) => text(object(entry).item_id)).filter(Boolean);
    if (itemIds.length === 0) return { items: [] };
    const details = unwrapResponse(
      await getJson('/api/v2/product/get_item_base_info', credentials, {
        item_id_list: itemIds.join(','),
      })
    );
    const products: NormalizedProduct[] = [];
    for (const entry of list(details.item_list)) {
      const item = object(entry);
      const models = list(item.model);
      const productThumbnail = imageUrl(item.image ?? item.images);
      if (models.length === 0) {
        products.push({
          externalProductId: text(item.item_id),
          externalSku: text(item.item_sku) || text(item.item_id),
          name: text(item.item_name, 'Produk Shopee'),
          thumbnailUrl: productThumbnail,
          status: 'ACTIVE',
        });
      } else {
        for (const modelEntry of models) {
          const model = object(modelEntry);
          const variantLabel = text(model.model_name) || text(model.model_sku);
          products.push({
            externalProductId: text(item.item_id),
            externalSku: text(model.model_sku) || text(model.model_name) || text(model.model_id),
            name: variantLabel
              ? `${text(item.item_name, 'Produk Shopee')} - ${variantLabel}`
              : text(item.item_name, 'Produk Shopee'),
            thumbnailUrl: imageUrl(model.image ?? model.images) ?? productThumbnail,
            status: 'ACTIVE',
          });
        }
      }
    }
    const offset = Number(page.next_offset);
    return { items: products, nextCursor: page.has_next_page && Number.isFinite(offset) ? String(offset) : undefined };
  },

  async listSettlements({ credentials, cursor, from, to }) {
    const page = unwrapResponse(
      await getJson('/api/v2/payment/get_escrow_list', credentials, {
        page_size: 50,
        page_no: cursor ? Number(cursor) : 1,
        release_time_from: Math.floor(from.getTime() / 1000),
        release_time_to: Math.floor(to.getTime() / 1000),
      })
    );
    const rows = list(page.escrow_list ?? page.order_income_list);
    const detailedRows = [];
    for (const entry of rows) {
      const row = object(entry);
      const orderSn = text(row.order_sn);
      if (!orderSn || row.order_income) {
        detailedRows.push(row);
        continue;
      }
      const detail = unwrapResponse(
        await getJson('/api/v2/payment/get_escrow_detail', credentials, {
          order_sn: orderSn,
        })
      );
      detailedRows.push({ ...row, ...detail, order_sn: orderSn });
    }
    return {
      items: detailedRows.map(normalizeShopeeSettlement),
      nextCursor: page.more ? String(Number(cursor || 1) + 1) : undefined,
    };
  },

  async listAds({ credentials, cursor, from, to }) {
    const reportPath = process.env.SHOPEE_ADS_REPORT_PATH;
    if (!reportPath) return { items: [] };
    const page = unwrapResponse(
      await getJson(reportPath, credentials, {
        start_date: from.toISOString().slice(0, 10),
        end_date: to.toISOString().slice(0, 10),
        cursor,
      })
    );
    const campaigns: NormalizedAdCampaign[] = list(page.campaign_list ?? page.data).map((entry) => {
      const row = object(entry);
      return {
        externalCampaignId: text(row.campaign_id),
        externalProductId: text(row.item_id) || undefined,
        name: text(row.campaign_name, 'Iklan Shopee'),
        campaignType: text(row.campaign_type) || undefined,
        status: text(row.status, 'UNKNOWN'),
        metrics: list(row.metrics).map((metricEntry) => {
          const metric = object(metricEntry);
          return {
            date: new Date(text(metric.date)),
            impressions: Number(metric.impressions || 0),
            clicks: Number(metric.clicks || 0),
            orders: Number(metric.orders || 0),
            unitsSold: Number(metric.units_sold || 0),
            spend: amount(metric.spend),
            attributedSales: amount(metric.gmv ?? metric.attributed_sales),
          };
        }),
      };
    });
    return { items: campaigns, nextCursor: text(page.next_cursor) || undefined };
  },

  verifyWebhook(rawBody, signature) {
    const { partnerKey } = config();
    return safeHexEqual(signShopeeWebhook(rawBody, partnerKey), signature);
  },

  parseWebhook(rawBody) {
    const payload = object(JSON.parse(rawBody));
    const data = object(payload.data);
    return {
      eventId: text(payload.event_id ?? payload.msg_id),
      eventType: text(payload.code ?? payload.event_type) || undefined,
      externalShopId: text(payload.shop_id) || undefined,
      orderId: text(data.ordersn ?? data.order_sn) || undefined,
    };
  },
};

export type { PageResult };
