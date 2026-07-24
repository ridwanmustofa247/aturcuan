import { NextResponse } from 'next/server';
import { requireMarketplacePreviewAccess } from '@/lib/marketplace/access';
import { syncMarketplaceConnection } from '@/lib/marketplace/sync';
import type { MarketplaceSyncResource } from '@/lib/marketplace/types';
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit';

export const maxDuration = 300;

const RESOURCES = new Set<MarketplaceSyncResource>(['ORDERS', 'PRODUCTS', 'FINANCE', 'ADS']);

export async function POST(request: Request) {
  const authResult = await requireMarketplacePreviewAccess({ write: true });
  if (!authResult.ok) return authResult.response;
  const limited = checkRateLimit(authResult.auth.userId, {
    name: 'marketplace-sync',
    limit: 30,
    windowMs: 60_000,
  });
  if (!limited.ok) return rateLimitResponse(limited, 'Sinkronisasi terlalu sering. Coba lagi sebentar.');

  const body = (await request.json().catch(() => null)) as {
    connectionId?: string;
    resource?: string;
  } | null;
  if (!body?.connectionId) {
    return NextResponse.json({ error: 'connectionId wajib diisi' }, { status: 400 });
  }
  // Prefer a single resource per request so each call fits proxy timeouts.
  const resources: MarketplaceSyncResource[] = body.resource
    ? [body.resource.toUpperCase() as MarketplaceSyncResource]
    : ['PRODUCTS', 'ORDERS', 'FINANCE', 'ADS'];
  if (resources.some((resource) => !RESOURCES.has(resource))) {
    return NextResponse.json({ error: 'Resource sinkronisasi tidak valid' }, { status: 400 });
  }

  try {
    const results = [];
    for (const resource of resources) {
      results.push({
        resource,
        ...(await syncMarketplaceConnection({
          companyId: authResult.auth.companyId,
          connectionId: body.connectionId,
          resource,
          trigger: 'MANUAL',
        })),
      });
    }
    return NextResponse.json({ ok: true, results });
  } catch (error) {
    console.error('POST /api/marketplace/sync', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Sinkronisasi marketplace gagal' },
      { status: 502 }
    );
  }
}
