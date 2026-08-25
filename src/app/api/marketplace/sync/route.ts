import { NextResponse } from 'next/server';
import { canAccessMarketplacePlatform, requireMarketplaceAccess, shopeeComingSoonResponse } from '@/lib/marketplace/access';
import { syncMarketplaceConnection } from '@/lib/marketplace/sync';
import type { MarketplaceSyncResource } from '@/lib/marketplace/types';
import { checkRateLimitAsync, rateLimitResponse } from '@/lib/rate-limit';
import { prisma } from '@/lib/prisma';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const RESOURCES = new Set<MarketplaceSyncResource>(['ORDERS', 'PRODUCTS', 'FINANCE', 'ADS']);

export async function POST(request: Request) {
  const authResult = await requireMarketplaceAccess({ write: true });
  if (!authResult.ok) return authResult.response;
  const limited = await checkRateLimitAsync(authResult.auth.userId, {
    name: 'marketplace-sync',
    limit: 40,
    windowMs: 60_000,
  });
  if (!limited.ok) return rateLimitResponse(limited, 'Sinkronisasi terlalu sering. Coba lagi sebentar.');

  const body = (await request.json().catch(() => null)) as {
    connectionId?: string;
    resource?: string;
    from?: string;
    to?: string;
    cursor?: string;
  } | null;
  if (!body?.connectionId) {
    return NextResponse.json({ error: 'connectionId wajib diisi' }, { status: 400 });
  }
  const connection = await prisma.marketplaceConnection.findFirst({
    where: {
      id: body.connectionId,
      companyId: authResult.auth.companyId,
    },
    select: { platform: true },
  });
  if (!connection) {
    return NextResponse.json({ error: 'Koneksi marketplace tidak ditemukan' }, { status: 404 });
  }
  if (!canAccessMarketplacePlatform(authResult.auth, connection.platform)) {
    return shopeeComingSoonResponse();
  }
  if (body.cursor !== undefined && (typeof body.cursor !== 'string' || body.cursor.length > 2_000)) {
    return NextResponse.json({ error: 'Cursor sinkronisasi tidak valid' }, { status: 400 });
  }
  // Prefer a single resource per request so each call fits proxy timeouts.
  const resources: MarketplaceSyncResource[] = body.resource
    ? [body.resource.toUpperCase() as MarketplaceSyncResource]
    : ['PRODUCTS', 'ORDERS', 'FINANCE', 'ADS'];
  if (resources.some((resource) => !RESOURCES.has(resource))) {
    return NextResponse.json({ error: 'Resource sinkronisasi tidak valid' }, { status: 400 });
  }

  const from = body.from ? new Date(body.from) : undefined;
  const to = body.to ? new Date(body.to) : undefined;
  if (from && Number.isNaN(from.getTime())) {
    return NextResponse.json({ error: 'Tanggal mulai tidak valid' }, { status: 400 });
  }
  if (to && Number.isNaN(to.getTime())) {
    return NextResponse.json({ error: 'Tanggal akhir tidak valid' }, { status: 400 });
  }
  if (from && to && from > to) {
    return NextResponse.json({ error: 'Rentang tanggal tidak valid' }, { status: 400 });
  }
  if (from && to) {
    const maxMs = 366 * 24 * 60 * 60 * 1000;
    if (to.getTime() - from.getTime() > maxMs) {
      return NextResponse.json({ error: 'Rentang sinkronisasi maksimal 366 hari' }, { status: 400 });
    }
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
          from,
          to,
          cursor: body.cursor,
        })),
      });
    }
    return NextResponse.json({ ok: true, results });
  } catch (error) {
    console.error('POST /api/marketplace/sync', error);
    const message = error instanceof Error ? error.message : 'Sinkronisasi marketplace gagal';
    // Finance enrichment should not block the rest of marketplace sync UX.
    if (resources.length === 1 && resources[0] === 'FINANCE') {
      return NextResponse.json({
        ok: true,
        results: [
          {
            resource: 'FINANCE',
            fetched: 0,
            created: 0,
            updated: 0,
            hasMore: false,
            warning: message,
          },
        ],
      });
    }
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
