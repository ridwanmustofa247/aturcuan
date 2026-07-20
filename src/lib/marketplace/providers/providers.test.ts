import { createHmac } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { normalizeShopeeOrder, normalizeShopeeSettlement } from './shopee';
import { signShopeeRequest, signShopeeWebhook } from './shopee/signing';
import { normalizeTikTokShopOrder } from './tiktok';
import { signTikTokShopRequest, signTikTokShopWebhook } from './tiktok/signing';

beforeAll(() => {
  vi.useRealTimers();
});

describe('Shopee provider contract', () => {
  it('menandatangani shop request sesuai base string resmi', () => {
    const expected = createHmac('sha256', 'secret')
      .update('123/api/v2/order/get_order_list1700000000token456')
      .digest('hex');
    expect(
      signShopeeRequest({
        partnerId: 123,
        partnerKey: 'secret',
        path: '/api/v2/order/get_order_list',
        timestamp: 1700000000,
        accessToken: 'token',
        shopId: '456',
      })
    ).toBe(expected);
    expect(signShopeeWebhook('{"id":1}', 'secret')).toBe(
      createHmac('sha256', 'secret').update('{"id":1}').digest('hex')
    );
  });

  it('menormalisasi order dan item Shopee', () => {
    const order = normalizeShopeeOrder({
      order_sn: 'SHP-1',
      order_status: 'COMPLETED',
      currency: 'IDR',
      create_time: 1700000000,
      item_list: [{
        item_id: 10,
        model_id: 20,
        item_name: 'Kaos',
        model_sku: 'KAOS-M',
        model_original_price: 100000,
        model_discounted_price: 90000,
        model_quantity_purchased: 2,
      }],
    });
    expect(order.externalOrderId).toBe('SHP-1');
    expect(order.items[0]).toMatchObject({
      externalSku: 'KAOS-M',
      quantity: '2',
      sellerDiscount: '20000',
      lineTotal: '180000',
    });
  });

  it('menormalisasi escrow Shopee sebagai sumber rekonsiliasi biaya', () => {
    expect(
      normalizeShopeeSettlement({
        order_sn: 'SHP-1',
        escrow_release_id: 'escrow-1',
        order_income: {
          order_original_price: '180000',
          commission_fee: '9000',
          refund_amount: '0',
          escrow_amount: '171000',
        },
      })
    ).toMatchObject({
      externalSettlementId: 'escrow-1',
      externalOrderId: 'SHP-1',
      grossAmount: '180000',
      feeAmount: '9000',
      netAmount: '171000',
    });
  });
});

describe('TikTok Shop provider contract', () => {
  it('menandatangani path, query terurut, dan raw body', () => {
    const path = '/orders/202309/orders/search';
    const query = { timestamp: 1700000000, app_key: 'app', access_token: 'ignored' };
    const rawBody = '{"page_size":10}';
    const base = `secret${path}app_keyapptimestamp1700000000${rawBody}secret`;
    expect(signTikTokShopRequest({ appSecret: 'secret', path, query, rawBody })).toBe(
      createHmac('sha256', 'secret').update(base).digest('hex')
    );
    expect(signTikTokShopWebhook('payload', 'secret')).toBe(
      createHmac('sha256', 'secret').update('payload').digest('hex')
    );
  });

  it('menormalisasi order dan item TikTok Shop', () => {
    const order = normalizeTikTokShopOrder({
      id: 'TTS-1',
      status: 'COMPLETED',
      create_time: 1700000000,
      payment: { currency: 'IDR', seller_discount: '1000', platform_discount: '2000' },
      line_items: [{
        id: 'line-1',
        product_id: 'p-1',
        seller_sku: 'SKU-1',
        product_name: 'Kopi',
        original_price: '50000',
        sale_price: '49000',
        quantity: 1,
      }],
    });
    expect(order.externalOrderId).toBe('TTS-1');
    expect(order.sellerDiscount).toBe('1000');
    expect(order.items[0]).toMatchObject({
      externalSku: 'SKU-1',
      lineTotal: '49000',
    });
  });
});
