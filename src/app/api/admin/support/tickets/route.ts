import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { parseAdminPagination, paginationPayload } from '@/lib/admin-api';
import { prisma } from '@/lib/prisma';
import {
  isSupportCategory,
  isSupportStatus,
  SUPPORT_CATEGORIES,
  SUPPORT_STATUSES,
} from '@/lib/support';

export const dynamic = 'force-dynamic';

const ASSIGNABLE_ADMIN_ROLES = ['OWNER', 'OPERATIONS', 'SUPPORT'] as const;

export async function GET(req: Request) {
  try {
    const auth = await requireAdminPermission('support_tickets.read');
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const searchParams = new URL(req.url).searchParams;
    const { page, pageSize, skip } = parseAdminPagination(searchParams);
    const search = (searchParams.get('search') || '').trim();
    const status = searchParams.get('status');
    const category = searchParams.get('category');
    const priority = searchParams.get('priority');
    const assignedToId = searchParams.get('assignedToId');

    const where: Prisma.SupportTicketWhereInput = {
      ...(search
        ? {
            OR: [
              { ticketNumber: { contains: search, mode: 'insensitive' } },
              { subject: { contains: search, mode: 'insensitive' } },
              { company: { name: { contains: search, mode: 'insensitive' } } },
              { createdBy: { name: { contains: search, mode: 'insensitive' } } },
              { createdBy: { email: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
      ...(isSupportStatus(status) ? { status } : {}),
      ...(isSupportCategory(category) ? { category } : {}),
      ...(priority === 'BUSINESS' || priority === 'NORMAL' ? { priority } : {}),
      ...(assignedToId === 'unassigned'
        ? { assignedToId: null }
        : assignedToId
          ? { assignedToId }
          : {}),
    };

    const [items, total, agents] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        skip,
        take: pageSize,
        include: {
          company: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true, email: true } },
          assignedTo: { select: { id: true, name: true, email: true } },
          reads: { where: { userId: auth.userId! }, select: { readAt: true } },
          _count: { select: { messages: true } },
        },
        orderBy: [
          { priority: 'desc' },
          { waitingSince: { sort: 'asc', nulls: 'last' } },
          { lastMessageAt: 'desc' },
        ],
      }),
      prisma.supportTicket.count({ where }),
      prisma.user.findMany({
        where: {
          adminAccessEnabled: true,
          adminRole: { in: [...ASSIGNABLE_ADMIN_ROLES] },
        },
        select: { id: true, name: true, email: true, adminRole: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    return NextResponse.json({
      items: items.map(({ reads, ...ticket }) => ({
        ...ticket,
        unread: !reads[0]?.readAt || reads[0].readAt < ticket.lastMessageAt,
      })),
      agents,
      categories: SUPPORT_CATEGORIES,
      statuses: SUPPORT_STATUSES,
      currentUserId: auth.userId,
      currentAdminRole: auth.adminRole,
      pagination: paginationPayload(page, pageSize, total),
    });
  } catch (error) {
    console.error('GET /api/admin/support/tickets', error);
    return NextResponse.json({ error: 'Gagal memuat antrean support' }, { status: 500 });
  }
}

