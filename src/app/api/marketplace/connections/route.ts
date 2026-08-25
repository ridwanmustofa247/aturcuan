import { NextResponse } from 'next/server';
import { canAccessMarketplacePlatform, requireMarketplaceAccess } from '@/lib/marketplace/access';
import { listMarketplaceConnections } from '@/lib/marketplace/connections';

export async function GET() {
  const authResult = await requireMarketplaceAccess();
  if (!authResult.ok) return authResult.response;
  const shopeeAvailable = canAccessMarketplacePlatform(authResult.auth, 'SHOPEE');
  const connections = await listMarketplaceConnections(authResult.auth.companyId, {
    includeShopee: shopeeAvailable,
  });
  return NextResponse.json({ connections, shopeeAvailable });
}
