import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  updateMany: vi.fn(),
  update: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    marketplaceProcessedWebhook: mocks,
  },
}));

import {
  claimMarketplaceWebhook,
  completeMarketplaceWebhook,
  failMarketplaceWebhook,
} from './webhooks';

describe('marketplace webhook idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mengklaim event baru', async () => {
    mocks.create.mockResolvedValue({ id: '1' });
    await expect(
      claimMarketplaceWebhook({ platform: 'SHOPEE', eventId: 'event-1' })
    ).resolves.toBe(true);
  });

  it('melewati event duplikat yang sudah diproses', async () => {
    mocks.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: '7.8.0',
      })
    );
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      claimMarketplaceWebhook({ platform: 'TIKTOK_SHOP', eventId: 'event-1' })
    ).resolves.toBe(false);
  });

  it('mengklaim ulang event gagal', async () => {
    mocks.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: '7.8.0',
      })
    );
    mocks.updateMany.mockResolvedValue({ count: 1 });
    await expect(
      claimMarketplaceWebhook({ platform: 'SHOPEE', eventId: 'event-2' })
    ).resolves.toBe(true);
  });

  it('menandai event selesai atau gagal', async () => {
    mocks.update.mockResolvedValue({});
    await completeMarketplaceWebhook('SHOPEE', 'event-3');
    await failMarketplaceWebhook('SHOPEE', 'event-4', new Error('boom'));
    expect(mocks.update).toHaveBeenCalledTimes(2);
    expect(mocks.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED', error: 'boom' }) })
    );
  });
});
