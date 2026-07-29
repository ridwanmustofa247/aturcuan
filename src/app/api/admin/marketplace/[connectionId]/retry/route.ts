import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';
import { syncMarketplaceConnection } from '@/lib/marketplace/sync';
import type { MarketplaceSyncResource } from '@/lib/marketplace/types';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const RESOURCES = new Set<MarketplaceSyncResource>(['ORDERS', 'PRODUCTS', 'FINANCE', 'ADS']);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ connectionId: string }> }
) {
  try {
    const auth = await requireAdminPermission('marketplace.retry');
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { connectionId } = await params;
    const body = await req.json().catch(() => null) as {
      resource?: string;
      confirmed?: boolean;
    } | null;
    const resource = body?.resource?.toUpperCase() as MarketplaceSyncResource;
    if (!body?.confirmed) {
      return NextResponse.json(
        { error: 'Konfirmasi diperlukan', code: 'CONFIRMATION_REQUIRED' },
        { status: 400 }
      );
    }
    if (!RESOURCES.has(resource)) {
      return NextResponse.json(
        { error: 'Resource sinkronisasi tidak valid', code: 'INVALID_RESOURCE' },
        { status: 400 }
      );
    }

    const connection = await prisma.marketplaceConnection.findUnique({
      where: { id: connectionId },
      include: { company: { select: { id: true, name: true } } },
    });
    if (!connection) {
      return NextResponse.json(
        { error: 'Koneksi marketplace tidak ditemukan', code: 'CONNECTION_NOT_FOUND' },
        { status: 404 }
      );
    }
    const activeLockAfter = new Date(Date.now() - 10 * 60 * 1000);
    if (connection.syncLockedAt && connection.syncLockedAt >= activeLockAfter) {
      return NextResponse.json(
        { error: 'Koneksi sedang sinkron. Tunggu hingga proses selesai.', code: 'SYNC_IN_PROGRESS' },
        { status: 409 }
      );
    }
    const latest = await prisma.marketplaceSyncLog.findFirst({
      where: { connectionId, resource },
      orderBy: { startedAt: 'desc' },
    });
    if (latest && latest.status !== 'FAILED' && connection.status !== 'ERROR') {
      return NextResponse.json(
        {
          error: 'Ulangi sinkronisasi hanya tersedia untuk resource yang gagal',
          code: 'RESOURCE_NOT_FAILED',
        },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'MARKETPLACE_SYNC_RETRIED',
        targetType: 'MARKETPLACE_CONNECTION',
        targetId: connectionId,
        companyId: connection.companyId,
        summary: `Meminta ulang sinkronisasi ${resource} untuk ${connection.company.name}`,
        changes: { resource, windowDays: 7 },
      });
    });

    const to = new Date();
    const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
    const result = await syncMarketplaceConnection({
      companyId: connection.companyId,
      connectionId,
      resource,
      trigger: 'MANUAL',
      from,
      to,
    });
    return NextResponse.json({ ok: true, resource, from, to, result });
  } catch (error) {
    console.error('POST /api/admin/marketplace/[connectionId]/retry', error);
    const message = error instanceof Error ? error.message : 'Sinkronisasi marketplace gagal';
    const busy = /sedang.*sinkron/i.test(message);
    return NextResponse.json(
      { error: message, code: busy ? 'SYNC_IN_PROGRESS' : 'MARKETPLACE_RETRY_FAILED' },
      { status: busy ? 409 : 502 }
    );
  }
}
