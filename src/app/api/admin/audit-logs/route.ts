import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import {
  paginationPayload,
  parseAdminPagination,
  parseDateFilter,
} from '@/lib/admin-api';
import { prisma } from '@/lib/prisma';

export async function GET(req: Request) {
  try {
    const auth = await requireAdminPermission('audit.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const searchParams = new URL(req.url).searchParams;
    const { page, pageSize, skip } = parseAdminPagination(searchParams);
    const search = (searchParams.get('search') || '').trim();
    const actor = (searchParams.get('actor') || '').trim();
    const action = (searchParams.get('action') || '').trim();
    const target = (searchParams.get('target') || '').trim();
    const dateFrom = parseDateFilter(searchParams.get('dateFrom'));
    const dateTo = parseDateFilter(searchParams.get('dateTo'), true);

    const where: Prisma.AdminAuditLogWhereInput = {
      ...(search
        ? {
            OR: [
              { summary: { contains: search, mode: 'insensitive' } },
              { actorEmailSnapshot: { contains: search, mode: 'insensitive' } },
              { action: { contains: search, mode: 'insensitive' } },
              { targetId: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(actor ? { actorEmailSnapshot: { contains: actor, mode: 'insensitive' } } : {}),
      ...(action ? { action } : {}),
      ...(target
        ? {
            OR: [
              { targetType: { contains: target, mode: 'insensitive' } },
              { targetId: { contains: target, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(dateFrom || dateTo
        ? {
            createdAt: {
              ...(dateFrom ? { gte: dateFrom } : {}),
              ...(dateTo ? { lte: dateTo } : {}),
            },
          }
        : {}),
    };

    const [items, total, actionRows] = await Promise.all([
      prisma.adminAuditLog.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.adminAuditLog.count({ where }),
      prisma.adminAuditLog.findMany({
        distinct: ['action'],
        select: { action: true },
        orderBy: { action: 'asc' },
      }),
    ]);

    return NextResponse.json({
      items: items.map((item) => ({
        ...item,
        changes: item.changesJson ? JSON.parse(item.changesJson) : null,
        changesJson: undefined,
      })),
      pagination: paginationPayload(page, pageSize, total),
      filters: { actions: actionRows.map((row) => row.action) },
    });
  } catch (error) {
    console.error('GET /api/admin/audit-logs', error);
    return NextResponse.json(
      { error: 'Gagal memuat Audit Log', code: 'ADMIN_AUDIT_FAILED' },
      { status: 500 }
    );
  }
}
