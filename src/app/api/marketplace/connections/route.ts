import { NextResponse } from 'next/server';
import { requireMarketplaceAccess } from '@/lib/marketplace/access';
import { listMarketplaceConnections } from '@/lib/marketplace/connections';

export async function GET() {
  const authResult = await requireMarketplaceAccess();
  if (!authResult.ok) return authResult.response;
  const connections = await listMarketplaceConnections(authResult.auth.companyId, {
    includeShopee: authResult.auth.isSuperAdmin,
  });
  return NextResponse.json({ connections });
}
