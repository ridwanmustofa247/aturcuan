import { NextResponse } from 'next/server';
import { requireMarketplacePreviewAccess } from '@/lib/marketplace/access';
import { listMarketplaceConnections } from '@/lib/marketplace/connections';

export async function GET() {
  const authResult = await requireMarketplacePreviewAccess();
  if (!authResult.ok) return authResult.response;
  const connections = await listMarketplaceConnections(authResult.auth.companyId);
  return NextResponse.json({ connections });
}
