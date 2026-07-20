import 'server-only';
import { randomBytes } from 'node:crypto';
import type { MarketplacePlatform } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { sha256 } from '@/lib/marketplace/crypto';

const STATE_TTL_MS = 10 * 60 * 1000;

export async function createMarketplaceOAuthState(input: {
  companyId: string;
  userId: string;
  platform: MarketplacePlatform;
  redirectUri: string;
}) {
  const state = randomBytes(32).toString('base64url');
  await prisma.marketplaceOAuthState.create({
    data: {
      companyId: input.companyId,
      userId: input.userId,
      platform: input.platform,
      redirectUri: input.redirectUri,
      nonceHash: sha256(state),
      expiresAt: new Date(Date.now() + STATE_TTL_MS),
    },
  });
  return state;
}

export async function consumeMarketplaceOAuthState(state: string) {
  const nonceHash = sha256(state);
  return prisma.$transaction(async (tx) => {
    const stored = await tx.marketplaceOAuthState.findUnique({ where: { nonceHash } });
    if (!stored || stored.usedAt || stored.expiresAt <= new Date()) return null;
    const claimed = await tx.marketplaceOAuthState.updateMany({
      where: { id: stored.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    return claimed.count === 1 ? stored : null;
  });
}
