import { createHmac } from 'node:crypto';

export function signShopeeRequest(input: {
  partnerId: string | number;
  partnerKey: string;
  path: string;
  timestamp: number;
  accessToken?: string;
  shopId?: string;
  merchantId?: string;
}): string {
  const base = [
    String(input.partnerId),
    input.path,
    String(input.timestamp),
    input.accessToken ?? '',
    input.shopId ?? input.merchantId ?? '',
  ].join('');
  return createHmac('sha256', input.partnerKey).update(base).digest('hex');
}

export function signShopeeWebhook(rawBody: string, partnerKey: string): string {
  return createHmac('sha256', partnerKey).update(rawBody).digest('hex');
}
