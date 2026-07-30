import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  findUser: vi.fn(),
  findOrders: vi.fn(),
}));

vi.mock('@/lib/marketplace/access', () => ({
  requireMarketplaceAccess: mocks.requireAccess,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mocks.findUser },
    marketplaceOrder: { findMany: mocks.findOrders },
  },
}));

import { GET } from './route';

describe('GET /api/marketplace/order-fulfillment', () => {
  beforeEach(() => {
    mocks.requireAccess.mockResolvedValue({
      ok: true,
      auth: { userId: 'user-1', companyId: 'company-1' },
    });
    mocks.findUser.mockResolvedValue({ isSuperAdmin: true });
    mocks.findOrders.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('memakai rentang tanggal pesanan yang dikirim marketplace', async () => {
    const from = '2026-07-24T00:00:00.000Z';
    const to = '2026-07-30T23:59:59.999Z';
    const response = await GET(
      new Request(
        `https://example.com/api/marketplace/order-fulfillment?platform=TIKTOK_SHOP&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      )
    );

    expect(response.status).toBe(200);
    expect(mocks.findOrders).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId: 'company-1',
          connection: { platform: 'TIKTOK_SHOP' },
          orderedAt: {
            gte: new Date(from),
            lte: new Date(to),
          },
        }),
      })
    );
  });

  it('default ke tujuh hari terakhir jika rentang tidak diberikan', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-30T12:00:00.000Z'));

    const response = await GET(
      new Request('https://example.com/api/marketplace/order-fulfillment?platform=SHOPEE')
    );
    const body = await response.json();
    const call = mocks.findOrders.mock.calls[0][0];
    const orderedAt = call.where.orderedAt as { gte: Date; lte: Date };

    expect(response.status).toBe(200);
    expect(orderedAt.gte.getDate()).toBe(24);
    expect(orderedAt.lte.getDate()).toBe(30);
    expect(body.from).toBe(orderedAt.gte.toISOString());
    expect(body.to).toBe(orderedAt.lte.toISOString());
  });

  it('menolak rentang tanggal yang tidak lengkap', async () => {
    const response = await GET(
      new Request(
        'https://example.com/api/marketplace/order-fulfillment?from=2026-07-24T00%3A00%3A00.000Z'
      )
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: 'Rentang tanggal harus lengkap',
    });
    expect(mocks.findOrders).not.toHaveBeenCalled();
  });
});
