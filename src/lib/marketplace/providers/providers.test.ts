import { createHmac } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { normalizeShopeeOrder, normalizeShopeeSettlement, shopeeProvider } from './shopee';
import { signShopeeRequest, signShopeeWebhook } from './shopee/signing';
import {
  applyTikTokFinanceStatement,
  estimatedShippingFromStatement,
  feesFromTikTokStatementTransactions,
  normalizeTikTokShopOrder,
  revenueFromTikTokStatement,
  tiktokShopProvider,
  totalBiayaFromTikTokStatement,
} from './tiktok';
import {
  parseTikTokShopWebhookChallenge,
  signTikTokShopRequest,
  signTikTokShopWebhook,
  signTikTokShopWebhookRaw,
} from './tiktok/signing';

beforeAll(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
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

  it('menyimpan state pada redirect callback karena Shopee hanya mengembalikan code dan shop_id', () => {
    vi.stubEnv('SHOPEE_PARTNER_ID', '123');
    vi.stubEnv('SHOPEE_PARTNER_KEY', 'secret');
    vi.stubEnv('SHOPEE_API_BASE_URL', 'https://openplatform.sandbox.test-stable.shopee.sg');

    const authorizationUrl = new URL(
      shopeeProvider.buildAuthorizationUrl({
        redirectUri: 'https://aturcuan.com/api/marketplace/callback/shopee',
        state: 'csrf-state',
      })
    );
    const callbackUrl = new URL(authorizationUrl.searchParams.get('redirect')!);

    expect(authorizationUrl.origin + authorizationUrl.pathname).toBe(
      'https://openplatform.sandbox.test-stable.shopee.sg/api/v2/shop/auth_partner'
    );
    expect(callbackUrl.toString()).toBe(
      'https://aturcuan.com/api/marketplace/callback/shopee?state=csrf-state'
    );
  });

  it('membaca respons token Shopee yang berada di root JSON', async () => {
    vi.stubEnv('SHOPEE_PARTNER_ID', '123');
    vi.stubEnv('SHOPEE_PARTNER_KEY', 'secret');
    vi.stubEnv('SHOPEE_API_BASE_URL', 'https://openplatform.sandbox.test-stable.shopee.sg');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        expire_in: 14_400,
      }))
      .mockResolvedValueOnce(Response.json({
        response: { shop_name: 'Toko Sandbox', region: 'ID', currency: 'IDR' },
      }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await shopeeProvider.exchangeAuthorizationCode({
      code: 'authorization-code',
      shopId: '987',
      redirectUri: 'https://aturcuan.com/api/marketplace/callback/shopee',
    });

    expect(result).toMatchObject({
      credentials: {
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        shopId: '987',
      },
      shopName: 'Toko Sandbox',
      region: 'ID',
      currency: 'IDR',
    });
    const tokenUrl = new URL(fetchMock.mock.calls[0][0]);
    expect(tokenUrl.origin + tokenUrl.pathname).toBe(
      'https://openplatform.sandbox.test-stable.shopee.sg/api/v2/auth/token/get'
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      code: 'authorization-code',
      shop_id: 987,
      partner_id: 123,
    });
  });

  it('membaca respons refresh token Shopee yang berada di root JSON', async () => {
    vi.stubEnv('SHOPEE_PARTNER_ID', '123');
    vi.stubEnv('SHOPEE_PARTNER_KEY', 'secret');
    vi.stubEnv('SHOPEE_API_BASE_URL', 'https://openplatform.sandbox.test-stable.shopee.sg');
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      access_token: 'new-access-token',
      refresh_token: 'new-refresh-token',
      expire_in: 14_400,
    }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await shopeeProvider.refreshCredentials({
      accessToken: 'old-access-token',
      refreshToken: 'refresh-token',
      shopId: '987',
    });

    expect(result.credentials).toEqual({
      accessToken: 'new-access-token',
      refreshToken: 'new-refresh-token',
      shopId: '987',
    });
  });

  it('memakai rentang release time untuk sinkronisasi Keuangan Shopee', async () => {
    vi.stubEnv('SHOPEE_PARTNER_ID', '123');
    vi.stubEnv('SHOPEE_PARTNER_KEY', 'secret');
    vi.stubEnv('SHOPEE_API_BASE_URL', 'https://openplatform.sandbox.test-stable.shopee.sg');
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      response: { escrow_list: [], more: false },
    }));
    vi.stubGlobal('fetch', fetchMock);

    await shopeeProvider.listSettlements({
      credentials: { accessToken: 'access-token', shopId: '987' },
      from: new Date('2026-08-19T00:00:00Z'),
      to: new Date('2026-08-25T23:59:59Z'),
    });

    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe(
      'https://openplatform.sandbox.test-stable.shopee.sg/api/v2/payment/get_escrow_list'
    );
    expect(url.searchParams.get('release_time_from')).toBe('1787097600');
    expect(url.searchParams.get('release_time_to')).toBe('1787702399');
    expect(url.searchParams.get('create_time_from')).toBeNull();
    expect(url.searchParams.get('create_time_to')).toBeNull();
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
    expect(order.isCod).toBe(false);
    expect(order.items[0]).toMatchObject({
      externalSku: 'KAOS-M',
      quantity: '2',
      sellerDiscount: '20000',
      lineTotal: '180000',
    });
  });

  it('menandai pesanan Shopee COD dari field cod', () => {
    expect(
      normalizeShopeeOrder({
        order_sn: 'SHP-COD',
        order_status: 'READY_TO_SHIP',
        currency: 'IDR',
        create_time: 1700000000,
        cod: true,
        item_list: [],
      }).isCod
    ).toBe(true);
  });

  it('menormalisasi escrow Shopee sebagai sumber rekonsiliasi biaya', () => {
    expect(
      normalizeShopeeSettlement({
        order_sn: 'SHP-1',
        escrow_release_id: 'escrow-1',
        order_income: {
          order_original_price: '180000',
          commission_fee: '9000',
          service_fee: '1500',
          seller_transaction_fee: '1000',
          refund_amount: '0',
          escrow_amount: '171000',
        },
      })
    ).toMatchObject({
      externalSettlementId: 'escrow-1',
      externalOrderId: 'SHP-1',
      grossAmount: '180000',
      feeAmount: '11500',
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
    expect(signTikTokShopWebhook('payload', 'app', 'secret')).toBe(
      createHmac('sha256', 'secret').update('apppayload').digest('hex')
    );
    expect(signTikTokShopWebhookRaw('payload', 'secret')).toBe(
      createHmac('sha256', 'secret').update('payload').digest('hex')
    );
  });

  it('membangun URL otorisasi Custom Service memakai service_id', () => {
    vi.stubEnv('TIKTOK_SHOP_APP_KEY', 'app-key');
    vi.stubEnv('TIKTOK_SHOP_APP_SECRET', 'app-secret');
    vi.stubEnv('TIKTOK_SHOP_SERVICE_ID', 'service-123');
    vi.stubEnv('TIKTOK_SHOP_AUTHORIZATION_URL', 'https://services.tiktokshop.com/open/authorize');

    const url = new URL(
      tiktokShopProvider.buildAuthorizationUrl({
        redirectUri: 'https://example.com/callback',
        state: 'csrf-state',
      })
    );
    expect(url.origin + url.pathname).toBe('https://services.tiktokshop.com/open/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      service_id: 'service-123',
      state: 'csrf-state',
    });
  });

  it('mem-parsing nama field webhook TikTok Shop dan membuat ID stabil', () => {
    const rawBody = JSON.stringify({
      type: 1,
      shop_id: 'shop-1',
      timestamp: 1700000000,
      data: { order_id: 'order-1' },
    });
    const first = tiktokShopProvider.parseWebhook(rawBody);
    const second = tiktokShopProvider.parseWebhook(rawBody);
    expect(first).toMatchObject({ externalShopId: 'shop-1', orderId: 'order-1' });
    expect(first.eventId).toBeTruthy();
    expect(second.eventId).toBe(first.eventId);
  });

  it('mengenali validation challenge callback TikTok Shop', () => {
    expect(parseTikTokShopWebhookChallenge('{"challenge":"verify-me"}')).toBe('verify-me');
    expect(parseTikTokShopWebhookChallenge('{"data":{"challenge":"nested"}}')).toBe('nested');
    expect(parseTikTokShopWebhookChallenge('{"type":1}')).toBeUndefined();
  });

  it('menukar auth code di token host lalu mengambil shop cipher dari Open API', async () => {
    vi.stubEnv('TIKTOK_SHOP_APP_KEY', 'app-key');
    vi.stubEnv('TIKTOK_SHOP_APP_SECRET', 'app-secret');
    vi.stubEnv('TIKTOK_SHOP_SERVICE_ID', 'service-123');
    vi.stubEnv('TIKTOK_SHOP_API_BASE_URL', 'https://open-api.tiktokglobalshop.com');
    vi.stubEnv('TIKTOK_SHOP_AUTH_BASE_URL', 'https://auth.tiktok-shops.com');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        code: 0,
        data: {
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          access_token_expire_in: 1800000000,
          refresh_token_expire_in: 1900000000,
          seller_name: 'Seller',
          seller_base_region: 'ID',
        },
      }))
      .mockResolvedValueOnce(Response.json({
        code: 0,
        data: {
          shops: [{
            id: 'shop-1',
            cipher: 'cipher-1',
            name: 'Toko Satu',
            region: 'ID',
          }],
        },
      }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await tiktokShopProvider.exchangeAuthorizationCode({
      code: 'auth-code',
      redirectUri: 'https://example.com/callback',
    });

    const tokenUrl = new URL(fetchMock.mock.calls[0][0]);
    const shopsUrl = new URL(fetchMock.mock.calls[1][0]);
    expect(tokenUrl.origin + tokenUrl.pathname).toBe(
      'https://auth.tiktok-shops.com/api/v2/token/get'
    );
    expect(tokenUrl.searchParams.get('auth_code')).toBe('auth-code');
    expect(shopsUrl.origin + shopsUrl.pathname).toBe(
      'https://open-api.tiktokglobalshop.com/authorization/202309/shops'
    );
    expect(fetchMock.mock.calls[1][1].headers['x-tts-access-token']).toBe('access-token');
    expect(result.credentials).toEqual({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      shopId: 'shop-1',
      merchantId: 'cipher-1',
    });
    expect(result.shopName).toBe('Toko Satu');
  });

  it('memanggil endpoint order resmi dengan shop cipher', async () => {
    vi.stubEnv('TIKTOK_SHOP_APP_KEY', 'app-key');
    vi.stubEnv('TIKTOK_SHOP_APP_SECRET', 'app-secret');
    vi.stubEnv('TIKTOK_SHOP_API_BASE_URL', 'https://open-api.tiktokglobalshop.com');
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      code: 0,
      data: { orders: [] },
    }));
    vi.stubGlobal('fetch', fetchMock);

    await tiktokShopProvider.listOrders({
      credentials: {
        accessToken: 'access-token',
        shopId: 'shop-1',
        merchantId: 'cipher-1',
      },
      from: new Date('2026-01-01T00:00:00Z'),
      to: new Date('2026-01-02T00:00:00Z'),
      orderIds: ['order-1'],
    });

    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.pathname).toBe('/order/202309/orders/search');
    expect(url.searchParams.get('shop_cipher')).toBe('cipher-1');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      order_ids: ['order-1'],
    });
    const unsettledUrl = new URL(fetchMock.mock.calls[1][0]);
    expect(unsettledUrl.pathname).toBe('/finance/202507/orders/unsettled');
    expect(unsettledUrl.searchParams.get('sort_field')).toBe('order_create_time');
    expect(unsettledUrl.searchParams.get('sort_order')).toBe('ASC');
  });

  it('melewati Finance per pesanan yang sudah memiliki data biaya tersimpan', async () => {
    vi.stubEnv('TIKTOK_SHOP_APP_KEY', 'app-key');
    vi.stubEnv('TIKTOK_SHOP_APP_SECRET', 'app-secret');
    vi.stubEnv('TIKTOK_SHOP_API_BASE_URL', 'https://open-api.tiktokglobalshop.com');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        code: 0,
        data: {
          orders: [{
            id: 'order-completed',
            status: 'COMPLETED',
            create_time: 1700000000,
            payment: { currency: 'IDR' },
            line_items: [],
          }],
        },
      }))
      .mockResolvedValueOnce(Response.json({ code: 0, data: { transactions: [] } }));
    vi.stubGlobal('fetch', fetchMock);

    await tiktokShopProvider.listOrders({
      credentials: {
        accessToken: 'access-token',
        shopId: 'shop-1',
        merchantId: 'cipher-1',
      },
      from: new Date('2026-02-01T00:00:00Z'),
      to: new Date('2026-02-02T00:00:00Z'),
      skipPerOrderFinanceOrderIds: ['order-completed'],
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new URL(fetchMock.mock.calls[1][0]).pathname).toBe(
      '/finance/202507/orders/unsettled'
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
    expect(order.isCod).toBe(false);
    expect(order.items[0]).toMatchObject({
      externalSku: 'SKU-1',
      lineTotal: '49000',
    });
  });

  it('menandai pesanan TikTok COD dari is_cod', () => {
    expect(
      normalizeTikTokShopOrder({
        id: 'TTS-COD',
        status: 'AWAITING_SHIPMENT',
        create_time: 1700000000,
        is_cod: true,
        payment: { currency: 'IDR' },
        line_items: [],
      }).isCod
    ).toBe(true);
  });

  it('mengambil semua jenis potongan TikTok termasuk komisi dinamis dan Growth Xtra', () => {
    const fees = feesFromTikTokStatementTransactions({
      sku_transactions: [
        {
          id: 'sku-1',
          est_fee_tax_amount: '28863',
          fee_tax_breakdown: {
            fee: {
              platform_commission_amount: '5648',
              affiliate_commission_amount: '4851',
              dynamic_commission_amount: '5480',
              voucher_xtra_service_fee_amount: '5817',
              xtra_plan_service_fee_amount: '5817',
              seller_order_processing_fee_amount: '1250',
            },
          },
        },
      ],
    });
    const total = fees.reduce((sum, fee) => sum + Number(fee.amount), 0);
    expect(total).toBe(28863);
    expect(fees.some((fee) => fee.label === 'Komisi dinamis')).toBe(true);
    expect(fees.some((fee) => fee.label.includes('Growth Xtra'))).toBe(true);
    expect(fees.some((fee) => fee.label === 'Biaya pemrosesan pesanan')).toBe(true);
  });

  it('tidak menghitung Gross Sales / Settlement / ongkir sebagai potongan marketplace', () => {
    const fees = feesFromTikTokStatementTransactions({
      sku_transactions: [
        {
          id: 'sku-1',
          est_fee_tax_amount: '10499',
          est_shipping_cost_amount: '990',
          est_settlement_amount: '54449',
          gross_sales_amount: '115499',
          net_sales_amount: '84302',
          customer_payment_amount: '84302',
          seller_discount_amount: '31199',
          platform_discount_amount: '15000',
          settlement_amount: '54449',
          revenue_amount: '84302',
          actual_shipping_fee_amount: '990',
          fee_tax_breakdown: {
            fee: {
              platform_commission_amount: '5648',
              affiliate_commission_amount: '4851',
            },
          },
        },
      ],
    });
    const total = fees.reduce((sum, fee) => sum + Number(fee.amount), 0);
    expect(total).toBe(10499);
    expect(fees.map((fee) => fee.label).sort()).toEqual([
      'Biaya komisi platform',
      'Komisi afiliasi',
    ]);
    expect(fees.some((fee) => /gross|settlement|shipping|revenue|payment|discount/i.test(fee.label))).toBe(false);
  });

  it('mengisi sisa fee dari est_fee_tax_amount jika rincian belum lengkap', () => {
    const fees = feesFromTikTokStatementTransactions({
      sku_transactions: [
        {
          id: 'sku-1',
          est_fee_tax_amount: '25149',
          fee_tax_breakdown: {
            fee: {
              platform_commission_amount: '5648',
              affiliate_commission_amount: '147',
            },
          },
        },
      ],
    });
    const total = fees.reduce((sum, fee) => sum + Number(fee.amount), 0);
    expect(total).toBe(25149);
    expect(fees.some((fee) => fee.label === 'Biaya marketplace lainnya')).toBe(true);
  });

  it('membaca semua key di dalam fee_tax_breakdown.fee termasuk field baru', () => {
    const fees = feesFromTikTokStatementTransactions({
      sku_transactions: [
        {
          id: 'sku-1',
          fee_tax_amount: '24159',
          fee_tax_breakdown: {
            fee: {
              platform_commission_amount: '5648',
              dynamic_commission_amount: '5480',
              affiliate_commission_amount: '147',
              voucher_xtra_service_fee_amount: '5817',
              xtra_plan_service_fee_amount: '5817',
              fee_per_item_sold_amount: '1250',
            },
          },
        },
      ],
    });
    const total = fees.reduce((sum, fee) => sum + Number(fee.amount), 0);
    expect(total).toBe(24159);
    expect(fees.some((fee) => fee.label === 'Komisi dinamis')).toBe(true);
    expect(fees.filter((fee) => fee.label.includes('Growth Xtra')).length).toBeGreaterThanOrEqual(1);
  });

  it('memakai fee_tax_amount order-level jika sku_transactions kosong', () => {
    const fees = feesFromTikTokStatementTransactions({
      order_id: '585024125537059928',
      fee_tax_amount: '24159',
      est_shipping_cost_amount: '990',
    });
    expect(fees).toHaveLength(1);
    expect(Number(fees[0]?.amount)).toBe(24159);
  });

  it('mengambil Total Pendapatan dari net_sales_amount Finance', () => {
    expect(
      revenueFromTikTokStatement({
        sku_transactions: [
          {
            id: 'sku-1',
            gross_sales_amount: '115499',
            net_sales_amount: '84302',
            seller_discount_amount: '31197',
          },
        ],
      })
    ).toBe('84302');
  });

  it('mengambil ongkir dari est_shipping_cost_amount', () => {
    expect(
      estimatedShippingFromStatement({
        sku_transactions: [
          {
            id: 'sku-1',
            est_shipping_cost_amount: '990',
            shipping_cost_breakdown: {
              actual_shipping_fee_amount: '5000',
              shipping_fee_discount_amount: '4010',
            },
          },
        ],
      })
    ).toBe('990');
  });

  it('menghitung ongkir dari shipping_cost_breakdown jika agregat kosong', () => {
    expect(
      estimatedShippingFromStatement({
        sku_transactions: [
          {
            id: 'sku-1',
            shipping_cost_breakdown: {
              actual_shipping_fee_amount: '5000',
              customer_paid_shipping_fee_amount: '0',
              shipping_fee_discount_amount: '4010',
              supplementary_component: {
                platform_shipping_fee_discount_amount: '0',
              },
            },
          },
        ],
      })
    ).toBe('990');
  });

  it('memasukkan biaya jarak Horizon+ ke ongkir saat agregat belum tersedia', () => {
    expect(
      estimatedShippingFromStatement({
        sku_transactions: [
          {
            id: 'sku-horizon',
            shipping_cost_breakdown: { distant_shipping_fee: '2500' },
          },
        ],
      })
    ).toBe('2500');
  });

  it('Total biaya unfinished = est_fee_tax + est_shipping (bukan hanya komisi platform)', () => {
    const statement = {
      sku_transactions: [
        {
          id: 'sku-1',
          est_fee_tax_amount: '24159',
          est_shipping_cost_amount: '990',
          est_revenue_amount: '84302',
          fee_tax_breakdown: {
            fee: {
              // Thin breakdown — typical before settlement.
              platform_commission_amount: '5648',
            },
          },
        },
      ],
    };
    const fees = feesFromTikTokStatementTransactions(statement);
    const feeTotal = fees.reduce((sum, fee) => sum + Number(fee.amount), 0);
    expect(feeTotal).toBe(24159);
    expect(totalBiayaFromTikTokStatement(statement)).toBe(25149);
  });

  it('Total biaya FinKami unfinished = est_revenue − est_settlement (tanpa est_fee_tax)', () => {
    // Real FinKami unfinished rows often expose settlement triangle before fee breakdown.
    expect(
      totalBiayaFromTikTokStatement({
        sku_transactions: [
          {
            id: 'sku-1',
            est_revenue_amount: '22559',
            est_settlement_amount: '15545',
          },
        ],
      })
    ).toBe(7014);
    expect(
      totalBiayaFromTikTokStatement({
        sku_transactions: [
          {
            id: 'sku-1',
            est_revenue_amount: '65799',
            est_settlement_amount: '46891',
          },
        ],
      })
    ).toBe(18908);
  });

  it('tidak memakai revenue penuh sebagai biaya jika settlement belum ada', () => {
    expect(
      totalBiayaFromTikTokStatement({
        sku_transactions: [{ id: 'sku-1', est_revenue_amount: '22559' }],
      })
    ).toBe(0);
  });

  it('applyTikTokFinanceStatement mengisi fee unfinished dari triangle FinKami', () => {
    const order = normalizeTikTokShopOrder({
      id: '585190293718140749',
      status: 'AWAITING_COLLECTION',
      create_time: 1700000000,
      payment: {
        currency: 'IDR',
        platform_commission: '1000',
        seller_discount: '0',
      },
      line_items: [{
        id: 'line-1',
        seller_sku: '1 Suwir',
        product_name: 'Suwir',
        original_price: '22559',
        sale_price: '22559',
        quantity: 1,
      }],
    });
    applyTikTokFinanceStatement(order, {
      sku_transactions: [
        {
          id: 'sku-1',
          est_revenue_amount: '22559',
          est_settlement_amount: '15545',
        },
      ],
    });
    const feeTotal = order.fees.reduce((sum, fee) => sum + Number(fee.amount), 0);
    expect(feeTotal).toBe(7014);
    expect(Number(order.sellerShippingCost)).toBe(0);
  });

  it('membaca baris Unsettled Transactions (order_id + est_*) seperti FinKami', () => {
    // Bulk unsettled API returns one row per order (not nested sku_transactions).
    const unsettledRow = {
      order_id: '585190293718140749',
      status: 'UNSETTLED',
      type: 'ORDER',
      est_revenue_amount: '22559',
      est_settlement_amount: '15545',
      est_fee_tax_amount: '7014',
    };
    expect(totalBiayaFromTikTokStatement(unsettledRow)).toBe(7014);
    const order = normalizeTikTokShopOrder({
      id: '585190293718140749',
      status: 'AWAITING_COLLECTION',
      create_time: 1700000000,
      payment: { currency: 'IDR' },
      line_items: [{
        id: 'line-1',
        seller_sku: '1 Suwir',
        product_name: 'Suwir',
        original_price: '22559',
        sale_price: '22559',
        quantity: 1,
      }],
    });
    applyTikTokFinanceStatement(order, unsettledRow);
    expect(order.fees.reduce((sum, fee) => sum + Number(fee.amount), 0)).toBe(7014);
  });
});
