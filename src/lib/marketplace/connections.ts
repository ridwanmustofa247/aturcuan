import 'server-only';
import type { MarketplaceConnection, MarketplacePlatform } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireMarketplaceConnectionLimit } from '@/lib/subscription/enforce';
import {
  decryptMarketplaceSecret,
  encryptMarketplaceSecret,
} from '@/lib/marketplace/crypto';
import type { MarketplaceCredentials, OAuthTokenResult } from '@/lib/marketplace/types';

export function serializeMarketplaceConnection(
  connection: Omit<MarketplaceConnection, 'credentialsEncrypted'>
) {
  return connection;
}

export async function listMarketplaceConnections(companyId: string) {
  return prisma.marketplaceConnection.findMany({
    where: {
      companyId,
      status: { not: 'REVOKED' },
    },
    omit: { credentialsEncrypted: true },
    orderBy: [{ platform: 'asc' }, { shopName: 'asc' }],
  });
}

export async function saveMarketplaceConnection(input: {
  companyId: string;
  userId: string;
  platform: MarketplacePlatform;
  token: OAuthTokenResult;
}) {
  const existing = await prisma.marketplaceConnection.findUnique({
    where: {
      companyId_platform_externalShopId: {
        companyId: input.companyId,
        platform: input.platform,
        externalShopId: input.token.credentials.shopId,
      },
    },
    select: { id: true },
  });

  if (!existing) {
    const violation = await requireMarketplaceConnectionLimit(input.companyId);
    if (violation) throw new Error(violation.message);
  }

  const encrypted = encryptMarketplaceSecret(input.token.credentials);
  return prisma.marketplaceConnection.upsert({
    where: {
      companyId_platform_externalShopId: {
        companyId: input.companyId,
        platform: input.platform,
        externalShopId: input.token.credentials.shopId,
      },
    },
    create: {
      companyId: input.companyId,
      connectedById: input.userId,
      platform: input.platform,
      externalShopId: input.token.credentials.shopId,
      shopName: input.token.shopName,
      region: input.token.region,
      currency: input.token.currency ?? 'IDR',
      credentialsEncrypted: encrypted,
      accessTokenExpiresAt: input.token.accessTokenExpiresAt,
      refreshTokenExpiresAt: input.token.refreshTokenExpiresAt,
    },
    update: {
      connectedById: input.userId,
      shopName: input.token.shopName,
      region: input.token.region,
      currency: input.token.currency ?? 'IDR',
      status: 'ACTIVE',
      credentialsEncrypted: encrypted,
      accessTokenExpiresAt: input.token.accessTokenExpiresAt,
      refreshTokenExpiresAt: input.token.refreshTokenExpiresAt,
      lastSyncError: null,
    },
    omit: { credentialsEncrypted: true },
  });
}

export function connectionCredentials(connection: Pick<MarketplaceConnection, 'credentialsEncrypted'>) {
  return decryptMarketplaceSecret<MarketplaceCredentials>(connection.credentialsEncrypted);
}

export async function revokeMarketplaceConnection(companyId: string, id: string) {
  // Hard-delete so orders, products, settlements, ads, and sync logs cascade away.
  // Soft REVOKED left stale marketplace data visible in ringkasan/pesanan.
  const result = await prisma.marketplaceConnection.deleteMany({
    where: { id, companyId },
  });
  return result.count === 1;
}
