import 'server-only';
import { Prisma, type MarketplacePlatform } from '@prisma/client';
import { prisma } from '@/lib/prisma';

const RETRY_AFTER_MS = 5 * 60 * 1000;

export async function claimMarketplaceWebhook(input: {
  platform: MarketplacePlatform;
  eventId: string;
  connectionId?: string;
}) {
  try {
    await prisma.marketplaceProcessedWebhook.create({
      data: {
        platform: input.platform,
        eventId: input.eventId,
        connectionId: input.connectionId,
      },
    });
    return true;
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
  }

  const staleBefore = new Date(Date.now() - RETRY_AFTER_MS);
  const reclaimed = await prisma.marketplaceProcessedWebhook.updateMany({
    where: {
      platform: input.platform,
      eventId: input.eventId,
      OR: [
        { status: 'FAILED' },
        { status: 'PROCESSING', updatedAt: { lt: staleBefore } },
      ],
    },
    data: {
      connectionId: input.connectionId,
      status: 'PROCESSING',
      error: null,
      attempts: { increment: 1 },
    },
  });
  return reclaimed.count === 1;
}

export async function completeMarketplaceWebhook(platform: MarketplacePlatform, eventId: string) {
  await prisma.marketplaceProcessedWebhook.update({
    where: { platform_eventId: { platform, eventId } },
    data: { status: 'COMPLETED', processedAt: new Date(), error: null },
  });
}

export async function failMarketplaceWebhook(
  platform: MarketplacePlatform,
  eventId: string,
  error: unknown
) {
  const message = error instanceof Error ? error.message : 'Webhook gagal diproses';
  await prisma.marketplaceProcessedWebhook.update({
    where: { platform_eventId: { platform, eventId } },
    data: { status: 'FAILED', error: message.slice(0, 1000) },
  });
}
