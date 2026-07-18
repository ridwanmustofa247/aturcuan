import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  actionCreate: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    whatsAppProcessedMessage: {
      create: mocks.create,
      update: mocks.update,
      updateMany: mocks.updateMany,
    },
    whatsAppActionLog: { create: mocks.actionCreate },
  },
}));

import {
  claimWhatsAppMessage,
  completeWhatsAppMessage,
  hashWhatsAppPayload,
} from './security';

describe('WhatsApp webhook idempotency', () => {
  beforeEach(() => {
    mocks.create.mockReset();
    mocks.update.mockReset();
    mocks.updateMany.mockReset();
  });

  it('claims a new Meta message once', async () => {
    mocks.create.mockResolvedValue({ id: 'row-1' });
    await expect(claimWhatsAppMessage('wamid.1', '628123')).resolves.toBe(true);
    expect(mocks.create).toHaveBeenCalledWith({
      data: { messageId: 'wamid.1', phoneE164: '628123' },
    });
  });

  it('treats a unique messageId conflict as duplicate', async () => {
    mocks.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: '7.8.0',
      })
    );
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(claimWhatsAppMessage('wamid.1')).resolves.toBe(false);
  });

  it('reclaims a previously failed delivery for retry', async () => {
    mocks.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('duplicate', {
        code: 'P2002',
        clientVersion: '7.8.0',
      })
    );
    mocks.updateMany.mockResolvedValue({ count: 1 });
    await expect(claimWhatsAppMessage('wamid.retry', '628123')).resolves.toBe(true);
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ messageId: 'wamid.retry' }),
        data: expect.objectContaining({ status: 'PROCESSING', error: null }),
      })
    );
  });

  it('marks a processed message completed', async () => {
    mocks.update.mockResolvedValue({ id: 'row-1' });
    await completeWhatsAppMessage('wamid.1');
    expect(mocks.update).toHaveBeenCalledWith({
      where: { messageId: 'wamid.1' },
      data: { status: 'COMPLETED', processedAt: expect.any(Date), error: null },
    });
  });
});

describe('WhatsApp audit payload hashing', () => {
  it('is deterministic without exposing the payload', () => {
    const hash = hashWhatsAppPayload({ amount: 100_000, account: 'BCA' });
    expect(hash).toBe(hashWhatsAppPayload({ amount: 100_000, account: 'BCA' }));
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain('BCA');
  });
});
