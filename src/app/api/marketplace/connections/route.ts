import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { listMarketplaceConnections } from '@/lib/marketplace/connections';

export async function GET() {
  const authResult = await requireCompanyAccess({ feature: 'marketplace' });
  if (!authResult.ok) return authResult.response;
  const connections = await listMarketplaceConnections(authResult.auth.companyId);
  return NextResponse.json({ connections });
}
