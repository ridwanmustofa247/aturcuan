import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import {
  paginationPayload,
  parseAdminPagination,
  parseDateFilter,
} from '@/lib/admin-api';
import { prisma } from '@/lib/prisma';

const PLATFORMS = ['SHOPEE', 'TIKTOK_SHOP'] as const;
const STATUSES = ['PENDING', 'ACTIVE', 'ERROR', 'REVOKED'] as const;
const RESOURCES = ['ORDERS', 'PRODUCTS', 'FINANCE', 'ADS'] as const;

export async function GET(req: Request) {
  try {
    const auth = await requireAdminPermission('marketplace.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const searchParams = new URL(req.url).searchParams;
    const { page, pageSize, skip } = parseAdminPagination(searchParams);
    const company = (searchParams.get('company') || '').trim();
    const platform = (searchParams.get('platform') || '').toUpperCase();
    const status = (searchParams.get('status') || '').toUpperCase();
    const resource = (searchParams.get('resource') || '').toUpperCase();
    const dateFrom = parseDateFilter(searchParams.get('dateFrom'));
    const dateTo = parseDateFilter(searchParams.get('dateTo'), true);

    const where: Prisma.MarketplaceConnectionWhereInput = {
      ...(company
        ? {
            company: {
              OR: [
                { id: company },
                { name: { contains: company, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
      ...(PLATFORMS.includes(platform as (typeof PLATFORMS)[number])
        ? { platform: platform as (typeof PLATFORMS)[number] }
        : {}),
      ...(STATUSES.includes(status as (typeof STATUSES)[number]) ? { status } : {}),
      ...(RESOURCES.includes(resource as (typeof RESOURCES)[number]) || dateFrom || dateTo
        ? {
            syncLogs: {
              some: {
                ...(RESOURCES.includes(resource as (typeof RESOURCES)[number])
                  ? { resource }
                  : {}),
                ...(dateFrom || dateTo
                  ? {
                      startedAt: {
                        ...(dateFrom ? { gte: dateFrom } : {}),
                        ...(dateTo ? { lte: dateTo } : {}),
                      },
                    }
                  : {}),
              },
            },
          }
        : {}),
    };

    const logWhere: Prisma.MarketplaceSyncLogWhereInput = {
      ...(RESOURCES.includes(resource as (typeof RESOURCES)[number]) ? { resource } : {}),
      ...(dateFrom || dateTo
        ? {
            startedAt: {
              ...(dateFrom ? { gte: dateFrom } : {}),
              ...(dateTo ? { lte: dateTo } : {}),
            },
          }
        : {}),
    };

    const [connections, total, companies] = await Promise.all([
      prisma.marketplaceConnection.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { updatedAt: 'desc' },
        include: {
          company: { select: { id: true, name: true } },
          connectedBy: { select: { id: true, name: true, email: true } },
          syncLogs: {
            where: logWhere,
            orderBy: { startedAt: 'desc' },
            take: 20,
          },
        },
      }),
      prisma.marketplaceConnection.count({ where }),
      prisma.company.findMany({
        where: { marketplaceConnections: { some: {} } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: 100,
      }),
    ]);

    const now = new Date();
    const tokenSoon = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const stale = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const activeLockAfter = new Date(now.getTime() - 10 * 60 * 1000);
    const items = connections.map((connection) => {
      const tokenExpiresAt =
        !connection.accessTokenExpiresAt
          ? connection.refreshTokenExpiresAt
          : !connection.refreshTokenExpiresAt
            ? connection.accessTokenExpiresAt
            : connection.accessTokenExpiresAt < connection.refreshTokenExpiresAt
              ? connection.accessTokenExpiresAt
              : connection.refreshTokenExpiresAt;
      const neverSynced =
        !connection.lastOrderSyncAt &&
        !connection.lastFinanceSyncAt &&
        !connection.lastAdsSyncAt &&
        !connection.syncLogs.some((log) => log.status === 'SUCCESS');
      const lastSyncAt = [
        connection.lastOrderSyncAt,
        connection.lastFinanceSyncAt,
        connection.lastAdsSyncAt,
        ...connection.syncLogs.map((log) => log.finishedAt),
      ]
        .filter((value): value is Date => Boolean(value))
        .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
      return {
        ...connection,
        credentialsEncrypted: undefined,
        syncLockId: undefined,
        tokenExpiresAt,
        lastSyncAt,
        isSyncing: Boolean(connection.syncLockedAt && connection.syncLockedAt >= activeLockAfter),
        health: {
          hasError: connection.status === 'ERROR' || Boolean(connection.lastSyncError),
          tokenEndingSoon: Boolean(tokenExpiresAt && tokenExpiresAt <= tokenSoon),
          neverSynced,
          stale: Boolean(lastSyncAt && lastSyncAt < stale),
        },
      };
    });

    return NextResponse.json({
      items,
      pagination: paginationPayload(page, pageSize, total),
      filters: {
        companies,
        platforms: PLATFORMS,
        statuses: STATUSES,
        resources: RESOURCES,
      },
    });
  } catch (error) {
    console.error('GET /api/admin/marketplace', error);
    return NextResponse.json(
      { error: 'Gagal memuat operasional marketplace', code: 'ADMIN_MARKETPLACE_FAILED' },
      { status: 500 }
    );
  }
}
