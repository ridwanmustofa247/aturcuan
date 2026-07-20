import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  sync: vi.fn(),
  claim: vi.fn(),
  complete: vi.fn(),
  fail: vi.fn(),
  revoke: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { marketplaceConnection: { findFirst: mocks.findFirst } },
}));
vi.mock('@/lib/marketplace/sync', () => ({ syncMarketplaceConnection: mocks.sync }));
vi.mock('@/lib/marketplace/webhooks', () => ({
  claimMarketplaceWebhook: mocks.claim,
  completeMarketplaceWebhook: mocks.complete,
  failMarketplaceWebhook: mocks.fail,
}));
vi.mock('@/lib/marketplace/connections', () => ({
  revokeMarketplaceConnection: mocks.revoke,
}));

import { GET, POST } from './route';
import { signTikTokShopWebhook } from '@/lib/marketplace/providers/tiktok/signing';

const context = {
  params: Promise.resolve({ platform: 'tiktok_shop' }),
};

describe('TikTok Shop webhook validation', () => {
  beforeEach(() => {
    vi.stubEnv('TIKTOK_SHOP_APP_KEY', 'app-key');
    vi.stubEnv('TIKTOK_SHOP_APP_SECRET', 'app-secret');
    mocks.findFirst.mockResolvedValue({
      id: 'connection-1',
      companyId: 'company-1',
    });
    mocks.claim.mockResolvedValue(true);
    mocks.sync.mockResolvedValue({ fetched: 1, created: 0, updated: 1 });
    mocks.complete.mockResolvedValue(undefined);
    mocks.revoke.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('mengembalikan GET challenge sebagai JSON', async () => {
    const response = await GET(
      new Request('https://example.com/api/marketplace/webhook/tiktok_shop?challenge=verify-me'),
      context
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ challenge: 'verify-me' });
  });

  it('mengembalikan POST challenge sebelum verifikasi signature', async () => {
    const response = await POST(
      new Request('https://example.com/api/marketplace/webhook/tiktok_shop', {
        method: 'POST',
        body: JSON.stringify({ challenge: 'verify-me' }),
        headers: { 'Content-Type': 'application/json' },
      }),
      context
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ challenge: 'verify-me' });
  });

  it('menyinkronkan order spesifik dari event status order', async () => {
    const rawBody = JSON.stringify({
      type: 1,
      shop_id: 'shop-1',
      timestamp: 1700000000,
      data: { order_id: 'order-1' },
    });
    const response = await POST(
      new Request('https://example.com/api/marketplace/webhook/tiktok_shop', {
        method: 'POST',
        body: rawBody,
        headers: {
          Authorization: signTikTokShopWebhook(rawBody, 'app-key', 'app-secret'),
        },
      }),
      context
    );

    expect(response.status).toBe(200);
    expect(mocks.sync).toHaveBeenCalledWith(
      expect.objectContaining({
        connectionId: 'connection-1',
        resource: 'ORDERS',
        orderIds: ['order-1'],
      })
    );
  });

  it('mencabut koneksi saat seller menghapus otorisasi', async () => {
    const rawBody = JSON.stringify({
      event_type: 'SELLER_DEAUTHORIZATION',
      event_id: 'event-1',
      shop_id: 'shop-1',
      data: {},
    });
    const response = await POST(
      new Request('https://example.com/api/marketplace/webhook/tiktok_shop', {
        method: 'POST',
        body: rawBody,
        headers: {
          Authorization: signTikTokShopWebhook(rawBody, 'app-key', 'app-secret'),
        },
      }),
      context
    );

    expect(response.status).toBe(200);
    expect(mocks.revoke).toHaveBeenCalledWith('company-1', 'connection-1');
    expect(mocks.sync).not.toHaveBeenCalled();
  });
});
