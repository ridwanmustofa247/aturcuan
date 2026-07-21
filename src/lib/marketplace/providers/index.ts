import type { MarketplacePlatform } from '@prisma/client';
import type { MarketplaceProvider } from '@/lib/marketplace/types';
import { shopeeProvider } from './shopee';
import { tiktokShopProvider } from './tiktok';

const providers: Record<MarketplacePlatform, MarketplaceProvider> = {
  SHOPEE: shopeeProvider,
  TIKTOK_SHOP: tiktokShopProvider,
};

export function marketplaceProvider(platform: MarketplacePlatform): MarketplaceProvider {
  return providers[platform];
}

export function parseMarketplacePlatform(value: string): MarketplacePlatform | null {
  const normalized = value.trim().toUpperCase().replace(/-/g, '_');
  if (normalized === 'SHOPEE') return 'SHOPEE';
  if (normalized === 'TIKTOK' || normalized === 'TIKTOK_SHOP') return 'TIKTOK_SHOP';
  return null;
}
