import type { MarketplacePlatform } from '@prisma/client';

export type MarketplaceCredentials = {
  accessToken: string;
  refreshToken?: string;
  shopId: string;
  merchantId?: string;
};

export type NormalizedOrderItem = {
  externalItemId: string;
  externalProductId?: string;
  externalSku?: string;
  /** Platform SKU/variant id — used to match catalog rows when seller_sku differs. */
  externalSkuId?: string;
  name: string;
  quantity: string;
  unitPrice: string;
  sellerDiscount: string;
  platformDiscount: string;
  lineTotal: string;
};

export type NormalizedFee = {
  externalId?: string;
  type: string;
  label: string;
  amount: string;
};

export type NormalizedRefund = {
  externalRefundId: string;
  status: string;
  amount: string;
  reason?: string;
  refundedAt?: Date;
};

export type NormalizedOrder = {
  externalOrderId: string;
  orderNumber?: string;
  status: string;
  currency: string;
  orderedAt: Date;
  paidAt?: Date;
  completedAt?: Date;
  sellerDiscount: string;
  platformDiscount: string;
  sellerShippingCost: string;
  reimbursement: string;
  isCod?: boolean;
  buyerAlias?: string;
  sourceUpdatedAt?: Date;
  rawPayload: unknown;
  items: NormalizedOrderItem[];
  fees: NormalizedFee[];
  refunds: NormalizedRefund[];
};

export type NormalizedProduct = {
  externalProductId: string;
  externalSku: string;
  name: string;
  thumbnailUrl?: string;
  status: string;
};

export type NormalizedSettlement = {
  externalSettlementId: string;
  externalOrderId?: string;
  status: string;
  currency: string;
  grossAmount: string;
  feeAmount: string;
  refundAmount: string;
  netAmount: string;
  periodStart?: Date;
  periodEnd?: Date;
  settledAt?: Date;
  rawPayload: unknown;
};

export type NormalizedAdCampaign = {
  externalCampaignId: string;
  externalProductId?: string;
  externalSku?: string;
  name: string;
  campaignType?: string;
  status: string;
  metrics: Array<{
    date: Date;
    impressions: number;
    clicks: number;
    orders: number;
    unitsSold: number;
    spend: string;
    attributedSales: string;
  }>;
};

export type PageResult<T> = {
  items: T[];
  nextCursor?: string;
};

export type OAuthTokenResult = {
  credentials: MarketplaceCredentials;
  shopName: string;
  region?: string;
  currency?: string;
  accessTokenExpiresAt?: Date;
  refreshTokenExpiresAt?: Date;
};

export type MarketplaceProvider = {
  platform: MarketplacePlatform;
  buildAuthorizationUrl(input: { redirectUri: string; state: string }): string;
  exchangeAuthorizationCode(input: {
    code: string;
    redirectUri: string;
    shopId?: string;
  }): Promise<OAuthTokenResult>;
  refreshCredentials(input: MarketplaceCredentials): Promise<OAuthTokenResult>;
  listOrders(input: {
    credentials: MarketplaceCredentials;
    cursor?: string;
    from: Date;
    to: Date;
    orderIds?: string[];
    /** Existing orders with saved Finance data do not need an expensive re-enrichment. */
    skipPerOrderFinanceOrderIds?: string[];
  }): Promise<PageResult<NormalizedOrder>>;
  listProducts(input: {
    credentials: MarketplaceCredentials;
    cursor?: string;
  }): Promise<PageResult<NormalizedProduct>>;
  listSettlements(input: {
    credentials: MarketplaceCredentials;
    cursor?: string;
    from: Date;
    to: Date;
  }): Promise<PageResult<NormalizedSettlement>>;
  listAds(input: {
    credentials: MarketplaceCredentials;
    cursor?: string;
    from: Date;
    to: Date;
  }): Promise<PageResult<NormalizedAdCampaign>>;
  verifyWebhook(rawBody: string, signature: string | null): boolean;
  parseWebhook(rawBody: string): {
    eventId: string;
    eventType?: string;
    externalShopId?: string;
    orderId?: string;
  };
};

export type MarketplaceSyncResource = 'ORDERS' | 'PRODUCTS' | 'FINANCE' | 'ADS';
