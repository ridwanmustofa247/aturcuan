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
import { extractMarketplaceThumbnail } from '@/lib/marketplace/thumbnail';

type JsonObject = Record<string, unknown>;
const object = (value: unknown): JsonObject =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, fallback = '') =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
const amount = (value: unknown) => text(value, '0');
const isTruthy = (value: unknown) =>
  value === true || value === 1 || value === '1' || value === 'true' || value === 'TRUE';
const looksLikeCod = (value: unknown) => {
  const label = text(value).trim().toUpperCase();
  return label === 'COD' || label.includes('CASH ON DELIVERY') || label.includes('BAYAR DI TEMPAT');
};
const imageUrl = (value: unknown): string | undefined => extractMarketplaceThumbnail(value);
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
    isCod:
      isTruthy(row.is_cod) ||
      looksLikeCod(row.payment_method_name) ||
      looksLikeCod(payment.payment_method_name),
    buyerAlias: text(object(row.recipient_address).name) || undefined,
    sourceUpdatedAt: dateFromValue(row.update_time),
    rawPayload: row,
    items,
    fees: extractPaymentFees(payment),
    refunds: [],
  };
}

function extractPaymentFees(payment: JsonObject): NormalizedOrder['fees'] {
  const candidates: Array<{ type: string; label: string; key: string }> = [
    { type: 'COMMISSION', label: 'Biaya komisi platform', key: 'platform_commission' },
    { type: 'TRANSACTION', label: 'Biaya transaksi', key: 'transaction_fee' },
    { type: 'SERVICE', label: 'Biaya layanan', key: 'service_fee' },
    { type: 'AFFILIATE', label: 'Komisi afiliasi', key: 'affiliate_commission' },
    { type: 'AFFILIATE', label: 'Komisi afiliasi', key: 'affiliate_commission_amount' },
  ];
  const fees: NormalizedOrder['fees'] = [];
  for (const candidate of candidates) {
    const value = Number(payment[candidate.key] ?? 0);
    if (!Number.isFinite(value) || value === 0) continue;
    // Avoid duplicate affiliate labels from amount/non-amount keys.
    if (fees.some((fee) => fee.label === candidate.label)) continue;
    fees.push({
      externalId: candidate.key,
      type: candidate.type,
      label: candidate.label,
      amount: String(Math.abs(value)),
    });
  }
  return fees;
}

/** Known labels for fee_tax_breakdown.fee keys (FinKami / Seller Center Indonesia). */
const FEE_FIELD_META: Record<string, { type: string; label: string }> = {
  platform_commission_amount: { type: 'COMMISSION', label: 'Biaya komisi platform' },
  dynamic_commission_amount: { type: 'COMMISSION', label: 'Komisi dinamis' },
  affiliate_commission_amount: { type: 'AFFILIATE', label: 'Komisi afiliasi' },
  affiliate_commission_amount_before_pit: { type: 'AFFILIATE', label: 'Komisi afiliasi' },
  affiliate_commission_before_pit_amount: { type: 'AFFILIATE', label: 'Komisi afiliasi' },
  affiliate_partner_commission_amount: { type: 'AFFILIATE', label: 'Komisi partner afiliasi' },
  affiliate_ads_commission_amount: { type: 'AFFILIATE', label: 'Komisi afiliasi iklan' },
  external_affiliate_marketing_fee_amount: { type: 'AFFILIATE', label: 'Komisi afiliasi eksternal' },
  tsp_commission_amount: { type: 'AFFILIATE', label: 'Komisi TSP' },
  transaction_fee_amount: { type: 'TRANSACTION', label: 'Biaya transaksi' },
  referral_fee_amount: { type: 'SERVICE', label: 'Biaya referral' },
  credit_card_handling_fee_amount: { type: 'TRANSACTION', label: 'Biaya handling kartu' },
  seller_paylater_handling_fee_amount: { type: 'TRANSACTION', label: 'Biaya PayLater' },
  sfp_service_fee_amount: { type: 'SERVICE', label: 'Biaya layanan SFP' },
  mall_service_fee_amount: { type: 'SERVICE', label: 'Biaya layanan Mall' },
  live_specials_fee_amount: { type: 'SERVICE', label: 'Biaya LIVE Specials' },
  bonus_cashback_service_fee_amount: { type: 'SERVICE', label: 'Biaya bonus cashback' },
  voucher_xtra_service_fee_amount: { type: 'SERVICE', label: 'Biaya layanan Growth Xtra' },
  xtra_plan_service_fee_amount: { type: 'SERVICE', label: 'Biaya layanan Growth Xtra' },
  flash_sales_service_fee_amount: { type: 'SERVICE', label: 'Biaya layanan flash sale' },
  pre_order_service_fee_amount: { type: 'SERVICE', label: 'Biaya layanan pre-order' },
  seller_order_processing_fee_amount: { type: 'SERVICE', label: 'Biaya pemrosesan pesanan' },
  order_processing_fee_amount: { type: 'SERVICE', label: 'Biaya pemrosesan pesanan' },
  fee_per_item_sold_amount: { type: 'SERVICE', label: 'Biaya pemrosesan pesanan' },
  per_item_sold_fee_amount: { type: 'SERVICE', label: 'Biaya pemrosesan pesanan' },
  cofunded_promotion_service_fee_amount: { type: 'SERVICE', label: 'Biaya co-funded promotion' },
  cofunded_promotion_fee_amount: { type: 'SERVICE', label: 'Biaya co-funded promotion' },
  eams_program_service_fee_amount: { type: 'SERVICE', label: 'Biaya program EAMS' },
  epr_pob_service_fee_amount: { type: 'SERVICE', label: 'Biaya EPR/POB' },
  dt_handling_fee_amount: { type: 'SERVICE', label: 'Biaya Dilayani Tokopedia' },
  refund_administration_fee_amount: { type: 'SERVICE', label: 'Biaya admin refund' },
};

function normalizeFeeKey(key: string) {
  return key
    .replace(/^fee_tax_breakdown_fee_/i, '')
    .replace(/^fee_/i, '');
}

function humanizeFeeLabel(key: string) {
  const normalized = normalizeFeeKey(key).replace(/_amount$/i, '').replace(/_/g, ' ').trim();
  return normalized ? `Biaya ${normalized}` : 'Biaya marketplace';
}

function metaForFeeKey(key: string): { type: string; label: string } {
  const normalized = normalizeFeeKey(key);
  return (
    FEE_FIELD_META[normalized]
    || FEE_FIELD_META[key]
    || {
      type: /affiliate|tsp_commission/i.test(key)
        ? 'AFFILIATE'
        : /commission/i.test(key)
          ? 'COMMISSION'
          : /transaction|handling|paylater/i.test(key)
            ? 'TRANSACTION'
            : 'SERVICE',
      label: humanizeFeeLabel(key),
    }
  );
}

/** Only keys inside fee_tax_breakdown.fee — never the whole statement row. */
function feeBreakdownFeeObject(row: JsonObject): JsonObject {
  const nested = object(row.fee_tax_breakdown);
  const fee = object(nested.fee);
  if (Object.keys(fee).length > 0) return fee;

  // Flattened payloads: fee_tax_breakdown_fee_platform_commission_amount on the row.
  const flattened: JsonObject = {};
  for (const [key, value] of Object.entries(row)) {
    const match = key.match(/^fee_tax_breakdown_fee_(.+)$/i);
    if (match) flattened[match[1]] = value;
  }
  for (const [key, value] of Object.entries(nested)) {
    if (key === 'fee' || key === 'tax') continue;
    if (/amount$/i.test(key)) flattened[key] = value;
  }
  return flattened;
}

function statementTransactionRows(data: JsonObject): JsonObject[] {
  const nested = list(
    data.sku_transactions
      ?? data.sku_transaction_list
      ?? data.transactions
      ?? data.statement_transactions
      ?? data.order_statements
  ).map(object);
  if (nested.length > 0) return nested;
  // Some responses put fee/settlement totals on the order-level data object itself.
  // Unfinished orders often have est_revenue + est_settlement before est_fee_tax lands.
  if (
    data.fee_tax_breakdown
    || data.est_fee_tax_amount
    || data.fee_tax_amount
    || data.fee_amount
    || data.est_settlement_amount
    || data.settlement_amount
    || data.est_revenue_amount
    || data.net_sales_amount
    || data.est_shipping_cost_amount
  ) {
    return [data];
  }
  return [];
}

/** True when TikTok exposed a settlement field (including explicit 0). */
function settlementAmountFromStatement(data: JsonObject): number | null {
  const rows = statementTransactionRows(data);
  const keys = ['est_settlement_amount', 'settlement_amount'] as const;
  let total = 0;
  let present = false;
  const read = (row: JsonObject) => {
    for (const key of keys) {
      const raw = row[key];
      if (raw === undefined || raw === null || raw === '') continue;
      const value = Number(raw);
      if (!Number.isFinite(value)) continue;
      present = true;
      total += Math.abs(value);
      return;
    }
  };
  if (rows.length > 0) {
    for (const row of rows) read(row);
  } else {
    read(data);
  }
  return present ? Math.round(total * 100) / 100 : null;
}

/** Official TikTok fee-tax total (settled fee_tax, else est_fee_tax). Shipping excluded. */
export function feeTaxTotalFromStatement(data: JsonObject): number {
  const rows = statementTransactionRows(data);
  let settled = 0;
  let estimated = 0;
  const add = (target: 'settled' | 'estimated', value: unknown) => {
    const amountValue = Number(value ?? 0);
    if (!Number.isFinite(amountValue) || amountValue === 0) return;
    if (target === 'settled') settled += Math.abs(amountValue);
    else estimated += Math.abs(amountValue);
  };

  for (const row of rows) {
    const beforeSettled = settled;
    add('settled', row.fee_tax_amount);
    if (settled === beforeSettled) add('estimated', row.est_fee_tax_amount);
  }
  if (settled === 0 && estimated === 0) {
    add('settled', data.fee_tax_amount);
    if (settled === 0) {
      add('estimated', data.est_fee_tax_amount);
      if (estimated === 0) add('estimated', data.fee_amount ?? data.total_fee_amount);
    }
  }
  return settled > 0 ? settled : estimated;
}

/**
 * Parse settled/estimated fees from Finance statement_transactions.
 * FinKami-style: Total fee must equal TikTok's official fee_tax / est_fee_tax.
 * Breakdown is kept when it fits; otherwise fall back to the aggregate.
 * Shipping is separate (est_shipping_cost_amount).
 */
export function feesFromTikTokStatementTransactions(data: JsonObject): NormalizedOrder['fees'] {
  const fees: NormalizedOrder['fees'] = [];
  const addFee = (type: string, label: string, value: number, externalId: string) => {
    if (!Number.isFinite(value) || value === 0) return false;
    fees.push({
      externalId,
      type,
      label,
      amount: String(Math.abs(value)),
    });
    return true;
  };

  const rows = statementTransactionRows(data);
  let detailedTotal = 0;

  for (const row of rows) {
    const rowId = text(row.id ?? row.sku_id ?? row.order_line_item_id, 'row');
    const feeObject = feeBreakdownFeeObject(row);

    for (const [key, raw] of Object.entries(feeObject)) {
      if (!/amount$/i.test(key)) continue;
      // Creator PIT withholding / tax remittances are not seller marketplace fees.
      if (/pit_withheld|sales_tax|import_vat|customs|gst_amount|sst_amount|vat_amount/i.test(key)) {
        continue;
      }
      // Bonus paid to creators (platform/cofunded) is not a seller deduction line in Total Biaya.
      if (/cofunded_creator_bonus/i.test(key)) continue;

      const amountValue = Number(raw ?? 0);
      if (!Number.isFinite(amountValue) || amountValue === 0) continue;
      const amount = Math.abs(amountValue);
      const meta = metaForFeeKey(key);
      const existing = fees.find((fee) => fee.label === meta.label);
      if (existing) {
        existing.amount = String(Number(existing.amount) + amount);
      } else {
        addFee(meta.type, meta.label, amount, `${rowId}-${normalizeFeeKey(key)}`);
      }
      detailedTotal += amount;
    }
  }

  const aggregate = feeTaxTotalFromStatement(data);

  // No official total → keep breakdown only (better than inventing a rate).
  if (!(aggregate > 0)) {
    return fees;
  }

  // FinKami / Seller Center: the number that matters is the official aggregate.
  if (fees.length === 0) {
    addFee('SETTLEMENT', 'Estimasi potongan marketplace', aggregate, 'order-est-fee');
    return fees;
  }

  const gap = Math.round((aggregate - detailedTotal) * 100) / 100;
  if (gap > 1) {
    // Breakdown incomplete (common before settlement) — fill to TikTok's est/fee total.
    addFee('SERVICE', 'Biaya marketplace lainnya', gap, 'order-fee-gap');
    return fees;
  }
  if (gap < -1) {
    // Breakdown overshot / noisy — trust TikTok aggregate only.
    return [{
      externalId: 'order-fee-aggregate',
      type: 'SETTLEMENT',
      label: 'Estimasi potongan marketplace',
      amount: String(aggregate),
    }];
  }
  return fees;
}

/**
 * Net seller shipping ("Ongkir") in Seller Center Total Biaya.
 * Prefer official aggregates; otherwise derive from shipping_cost_breakdown.
 */
export function estimatedShippingFromStatement(data: JsonObject): string | undefined {
  const rows = statementTransactionRows(data);

  const readAggregate = (row: JsonObject): number => {
    for (const key of ['est_shipping_cost_amount', 'shipping_cost_amount'] as const) {
      const value = Number(row[key] ?? Number.NaN);
      if (Number.isFinite(value) && value !== 0) return Math.abs(value);
    }
    return 0;
  };

  const readBreakdownNet = (row: JsonObject): number => {
    const breakdown = object(row.shipping_cost_breakdown);
    const supplementary = object(breakdown.supplementary_component);
    // Flattened alternate keys on the SKU row.
    const pick = (...keys: string[]) => {
      for (const key of keys) {
        const value = Number(
          breakdown[key]
            ?? supplementary[key]
            ?? row[`shipping_cost_breakdown_${key}`]
            ?? row[`shipping_cost_breakdown_supplementary_component_${key}`]
            ?? Number.NaN
        );
        if (Number.isFinite(value) && value !== 0) return value;
      }
      return 0;
    };

    // Net seller-borne shipping ≈ actual/logistik − customer paid − discounts/incentives + return/exchange.
    const charges =
      Math.abs(pick('actual_shipping_fee_amount'))
      + Math.abs(pick('return_shipping_fee_amount'))
      + Math.abs(pick('exchange_shipping_fee_amount'))
      + Math.abs(pick('replacement_shipping_fee_amount'))
      + Math.abs(pick('return_shipping_label_fee_amount'))
      + Math.abs(pick('shipping_insurance_fee_amount'))
      + Math.abs(pick('signature_confirmation_fee_amount'))
      + Math.abs(pick('seller_self_shipping_service_fee_amount'))
      + Math.abs(pick('fbm_shipping_cost_amount'))
      + Math.abs(pick('fbt_shipping_cost_amount'))
      + Math.abs(pick('fbt_fulfillment_fee_amount'))
      + Math.abs(pick('distant_shipping_fee'));

    const credits =
      Math.abs(pick('customer_paid_shipping_fee_amount'))
      + Math.abs(pick('shipping_fee_discount_amount'))
      + Math.abs(pick('platform_shipping_fee_discount_amount'))
      + Math.abs(pick('promo_shipping_incentive_amount'))
      + Math.abs(pick('customer_shipping_fee_offset_amount'))
      + Math.abs(pick('fbt_fulfillment_fee_reimbursement_amount'));

    if (charges === 0 && credits === 0) return 0;
    return Math.max(0, Math.round((charges - credits) * 100) / 100);
  };

  let total = 0;
  if (rows.length > 0) {
    for (const row of rows) {
      const aggregate = readAggregate(row);
      total += aggregate > 0 ? aggregate : readBreakdownNet(row);
    }
  } else {
    const aggregate = readAggregate(data);
    total = aggregate > 0 ? aggregate : readBreakdownNet(data);
  }

  // Order-level aggregate only when SKU rows had no shipping fields.
  if (total === 0) {
    const aggregate = readAggregate(data);
    total = aggregate > 0 ? aggregate : readBreakdownNet(data);
  }

  return total > 0 ? String(total) : undefined;
}

/**
 * Seller Center / FinKami Total Biaya.
 * Prefer FinKami triangle: pendapatan − settlement (= fees + ongkir ± adjustments).
 * Fall back to est_fee_tax + est_shipping when settlement is not yet exposed.
 */
export function totalBiayaFromTikTokStatement(data: JsonObject): number {
  const revenue = Number(revenueFromTikTokStatement(data) ?? 0);
  const settlement = settlementAmountFromStatement(data);
  if (
    Number.isFinite(revenue)
    && revenue > 0
    && settlement != null
    && settlement >= 0
    && revenue >= settlement
  ) {
    const triangle = Math.round((revenue - settlement) * 100) / 100;
    if (triangle > 0) return triangle;
  }
  const fees = feeTaxTotalFromStatement(data);
  const shipping = Number(estimatedShippingFromStatement(data) ?? 0);
  return Math.round((fees + (Number.isFinite(shipping) ? shipping : 0)) * 100) / 100;
}

/**
 * Apply Finance statement_transactions onto a normalized order (FinKami-style).
 * Only replaces payment fees when Finance yields a positive Total Biaya.
 */
export function applyTikTokFinanceStatement(
  order: NormalizedOrder,
  statement: JsonObject
): void {
  const totalBiaya = totalBiayaFromTikTokStatement(statement);
  const shipping = estimatedShippingFromStatement(statement);
  const shippingNum = Number(shipping ?? 0);
  const feeTax = feeTaxTotalFromStatement(statement);

  if (!(totalBiaya > 0) && !(feeTax > 0)) {
    // Finance returned empty estimates — keep thin payment fees rather than wiping to 0
    // (0 triggers a misleading shop-average % in older clients).
    return;
  }

  // Marketplace fee column = Total Biaya − ongkir (ongkir stays in sellerShippingCost).
  const feeTarget = totalBiaya > 0
    ? Math.max(0, Math.round((totalBiaya - (shippingNum > 0 ? shippingNum : 0)) * 100) / 100)
    : feeTax;

  let fees = feesFromTikTokStatementTransactions(statement);
  const feeTotal = fees.reduce((sum, fee) => sum + Number(fee.amount || 0), 0);
  if (feeTarget > 0) {
    if (feeTotal <= 0 || Math.abs(feeTotal - feeTarget) > 1) {
      order.fees = [{
        externalId: 'order-est-fee',
        type: 'SETTLEMENT',
        label: 'Estimasi potongan marketplace',
        amount: String(feeTarget),
      }];
    } else {
      order.fees = fees;
    }
  }

  if (shipping && shippingNum > 0) {
    order.sellerShippingCost = shipping;
  } else if (totalBiaya > 0 && feeTarget >= totalBiaya) {
    // Triangle already includes ongkir but shipping field is not ready yet.
    order.sellerShippingCost = '0';
  }

  const revenue = revenueFromTikTokStatement(statement);
  if (revenue) {
    const itemGross = orderItemGrossTotal(order);
    const pendapatan = Number(revenue);
    if (itemGross > 0 && Number.isFinite(pendapatan) && pendapatan > 0) {
      order.sellerDiscount = String(
        Math.max(0, Math.round((itemGross - pendapatan) * 100) / 100)
      );
    }
  }
}

/**
 * Seller Center "Total Pendapatan" / subtotal after seller discounts.
 * Prefer Finance net sales over product original_price.
 */
export function revenueFromTikTokStatement(data: JsonObject): string | undefined {
  const rows = statementTransactionRows(data);
  let total = 0;
  const add = (value: unknown) => {
    const amountValue = Number(value ?? 0);
    if (Number.isFinite(amountValue) && amountValue !== 0) total += Math.abs(amountValue);
  };
  for (const row of rows) {
    const before = total;
    add(row.net_sales_amount);
    if (total !== before) continue;
    add(row.est_revenue_amount);
    if (total !== before) continue;
    add(row.revenue_amount);
    if (total !== before) continue;
    add(row.after_seller_discounts_subtotal_amount);
  }
  if (total === 0) {
    add(data.net_sales_amount);
    add(data.est_revenue_amount);
    add(data.revenue_amount);
    add(data.after_seller_discounts_subtotal_amount);
  }
  return total > 0 ? String(total) : undefined;
}

function orderItemGrossTotal(order: NormalizedOrder): number {
  return order.items.reduce((sum, item) => {
    const qty = Number(item.quantity || 0);
    const price = Number(item.unitPrice || 0);
    if (!Number.isFinite(qty) || !Number.isFinite(price)) return sum;
    return sum + qty * price;
  }, 0);
}

async function fetchOrderStatementTransactions(
  credentials: MarketplaceCredentials,
  orderId: string
): Promise<JsonObject | null> {
  const paths = [
    `/finance/202501/orders/${orderId}/statement_transactions`,
    `/finance/202309/orders/${orderId}/statement_transactions`,
  ];
  for (const path of paths) {
    try {
      return await requestJson(path, credentials, {}, 'GET', undefined, {
        attempts: 3,
        timeoutMs: 12_000,
      });
    } catch {
      // Try older version / keep payment fees if Finance is unavailable.
    }
  }
  return null;
}

/** Short-lived cache so multi-page order sync does not re-pull unsettled every page. */
let unsettledCache: {
  key: string;
  until: number;
  map: Map<string, JsonObject>;
  ok: boolean;
} | null = null;

/**
 * FinKami-style source for unfinished fees: Get Unsettled Transactions (bulk).
 * Avoids N× per-order statement calls that hit TikTok Finance's tiny shared QPS.
 */
async function fetchUnsettledTransactionsByOrderId(
  credentials: MarketplaceCredentials,
  from: Date,
  to: Date
): Promise<{ map: Map<string, JsonObject>; ok: boolean }> {
  const key = `${credentials.shopId}:${from.getTime()}:${to.getTime()}`;
  if (unsettledCache && unsettledCache.key === key && Date.now() < unsettledCache.until) {
    return { map: unsettledCache.map, ok: unsettledCache.ok };
  }

  const map = new Map<string, JsonObject>();
  const paths = [
    '/finance/202507/orders/unsettled',
    '/finance/202501/orders/unsettled',
    '/finance/202309/orders/unsettled',
  ];
  let ok = false;

  for (const path of paths) {
    let pageToken: string | undefined;
    let pages = 0;
    try {
      do {
        const data = await requestJson(
          path,
          credentials,
          {
            page_size: 100,
            page_token: pageToken,
            sort_field: 'order_create_time',
            sort_order: 'ASC',
            search_time_ge: Math.floor(from.getTime() / 1000),
            search_time_lt: Math.floor(to.getTime() / 1000),
          },
          'GET',
          undefined,
          { attempts: 2, timeoutMs: 15_000 }
        );
        ok = true;
        const rows = list(
          data.transactions
            ?? data.unsettled_transactions
            ?? data.statement_transactions
            ?? data.sku_transactions
        );
        for (const entry of rows) {
          const row = object(entry);
          const orderId = text(row.order_id ?? row.orderId);
          if (!orderId) continue;
          // Keep the richest row when an order appears more than once.
          const prev = map.get(orderId);
          const prevBiaya = prev ? totalBiayaFromTikTokStatement(prev) : 0;
          const nextBiaya = totalBiayaFromTikTokStatement(row);
          if (!prev || nextBiaya >= prevBiaya) {
            map.set(orderId, row);
          }
        }
        pageToken = text(data.next_page_token) || undefined;
        pages += 1;
        if (pageToken) await new Promise((resolve) => setTimeout(resolve, 250));
      } while (pageToken && pages < 20);
      if (ok) break;
    } catch {
      // Try older API version.
    }
  }

  unsettledCache = { key, until: Date.now() + 120_000, map, ok };
  return { map, ok };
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

  async listOrders({
    credentials,
    cursor,
    from,
    to,
    orderIds,
    skipPerOrderFinanceOrderIds = [],
  }) {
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
    const orders = list(data.orders).map(normalizeTikTokShopOrder);
    const ordersWithSavedFinance = new Set(skipPerOrderFinanceOrderIds);
    // Prefer bulk Unsettled Transactions (FinKami) — one paginated pull, not N Finance calls.
    const { map: unsettledByOrder, ok: unsettledOk } =
      await fetchUnsettledTransactionsByOrderId(credentials, from, to);
    for (const order of orders) {
      const status = order.status.toUpperCase();
      if (status.includes('UNPAID') || status.includes('CANCEL')) {
        continue;
      }
      const unsettled = unsettledByOrder.get(order.externalOrderId);
      if (unsettled) {
        applyTikTokFinanceStatement(order, unsettled);
        continue;
      }
      // Do not re-fetch a statement already captured in a previous sync. This keeps
      // full Finance accuracy for new orders while avoiding N× duplicate API calls.
      const needsPerOrderFinance =
        !ordersWithSavedFinance.has(order.externalOrderId)
        && (!unsettledOk || status.includes('DELIVER') || status.includes('COMPLETE'));
      if (!needsPerOrderFinance) continue;
      const paymentFeeTotal = order.fees.reduce((sum, fee) => sum + Number(fee.amount || 0), 0);
      if (paymentFeeTotal > 0) continue;
      const statement = await fetchOrderStatementTransactions(credentials, order.externalOrderId);
      if (statement) {
        applyTikTokFinanceStatement(order, statement);
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return {
      items: orders,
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
    const detailConcurrency = 4;
    for (let start = 0; start < summaries.length; start += detailConcurrency) {
      const batch = await Promise.all(
        summaries.slice(start, start + detailConcurrency).map(async (entry) => {
          const summary = object(entry);
          const productId = text(summary.id ?? summary.product_id);
          if (!productId) return entry;
          try {
            const detail = await requestJson(
              `/product/202309/products/${productId}`,
              credentials,
              {},
              'GET',
              undefined,
              { attempts: 1, timeoutMs: 8_000 }
            );
            return {
              ...summary,
              ...detail,
              skus: list(detail.skus).length ? detail.skus : summary.skus,
            };
          } catch {
            return entry;
          }
        })
      );
      detailed.push(...batch);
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
