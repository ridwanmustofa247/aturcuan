import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';
import {
  canAdminAssignSupportTicket,
  isSupportStatus,
  SUPPORT_CATEGORIES,
  SUPPORT_STATUSES,
  ticketStateForAdminStatus,
} from '@/lib/support';
import type { SupportTicketStatus } from '@prisma/client';
import {
  notifyCustomerOfSupportReply,
  warnSupportEmailFailure,
} from '@/lib/support-email';

const ASSIGNABLE_ADMIN_ROLES = ['OWNER', 'OPERATIONS', 'SUPPORT'] as const;

type AdminTicketRouteContext = { params: Promise<{ id: string }> };

export async function GET(
  _req: Request,
  context: AdminTicketRouteContext
) {
  try {
    const auth = await requireAdminPermission('support_tickets.read');
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { id } = await context.params;
    const ticket = await prisma.supportTicket.findUnique({
      where: { id },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            subscription: { select: { plan: true, status: true } },
          },
        },
        createdBy: { select: { id: true, name: true, email: true, phone: true } },
        assignedTo: { select: { id: true, name: true, email: true } },
        reads: { where: { userId: auth.userId! }, select: { readAt: true } },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            author: { select: { id: true, name: true, email: true } },
            attachments: {
              select: {
                id: true,
                originalName: true,
                mimeType: true,
                sizeBytes: true,
              },
            },
          },
        },
      },
    });
    if (!ticket) return NextResponse.json({ error: 'Tiket tidak ditemukan' }, { status: 404 });
    const { reads, ...rest } = ticket;
    return NextResponse.json({
      ...rest,
      unread: !reads[0]?.readAt || reads[0].readAt < ticket.lastMessageAt,
      categories: SUPPORT_CATEGORIES,
      statuses: SUPPORT_STATUSES,
      currentUserId: auth.userId,
      currentAdminRole: auth.adminRole,
    });
  } catch (error) {
    console.error('GET /api/admin/support/tickets/[id]', error);
    return NextResponse.json({ error: 'Gagal memuat tiket support' }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  context: AdminTicketRouteContext
) {
  try {
    const auth = await requireAdminPermission('support_tickets.manage');
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await context.params;
    const body = (await req.json().catch(() => null)) as {
      status?: unknown;
      assignedToId?: unknown;
    } | null;
    const hasStatus = body && Object.prototype.hasOwnProperty.call(body, 'status');
    const hasAssignee = body && Object.prototype.hasOwnProperty.call(body, 'assignedToId');
    if (!hasStatus && !hasAssignee) {
      return NextResponse.json({ error: 'Tidak ada perubahan yang dikirim' }, { status: 400 });
    }
    if (hasStatus && !isSupportStatus(body?.status)) {
      return NextResponse.json({ error: 'Status tiket tidak valid' }, { status: 400 });
    }
    const assignedToId =
      body?.assignedToId === null || body?.assignedToId === ''
        ? null
        : typeof body?.assignedToId === 'string'
          ? body.assignedToId
          : undefined;
    if (hasAssignee && assignedToId === undefined) {
      return NextResponse.json({ error: 'Penanggung jawab tidak valid' }, { status: 400 });
    }
    const current = await prisma.supportTicket.findUnique({
      where: { id },
      include: {
        createdBy: { select: { name: true, email: true } },
      },
    });
    if (!current) return NextResponse.json({ error: 'Tiket tidak ditemukan' }, { status: 404 });

    if (
      hasAssignee &&
      !canAdminAssignSupportTicket({
        role: auth.adminRole!,
        actorUserId: auth.userId!,
        currentAssignedToId: current.assignedToId,
        nextAssignedToId: assignedToId!,
      })
    ) {
        return NextResponse.json(
          { error: 'Anda tidak dapat menugaskan tiket kepada petugas tersebut' },
          { status: 403 }
        );
    }
    if (assignedToId) {
      const assignee = await prisma.user.findFirst({
        where: {
          id: assignedToId,
          adminAccessEnabled: true,
          adminRole: { in: [...ASSIGNABLE_ADMIN_ROLES] },
        },
        select: { id: true },
      });
      if (!assignee) {
        return NextResponse.json({ error: 'Petugas support tidak ditemukan' }, { status: 400 });
      }
    }

    const changedAt = new Date();
    const updateData = {
      ...(hasStatus
        ? ticketStateForAdminStatus(
            body!.status as SupportTicketStatus,
            changedAt
          )
        : {}),
      ...(hasAssignee ? { assignedToId } : {}),
    };
    const saved = await prisma.$transaction(async (tx) => {
      const updated = await tx.supportTicket.update({
        where: { id },
        data: updateData,
        include: {
          company: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true, email: true } },
          assignedTo: { select: { id: true, name: true, email: true } },
          _count: { select: { messages: true } },
        },
      });
      await tx.supportTicketRead.upsert({
        where: { ticketId_userId: { ticketId: id, userId: auth.userId! } },
        create: { ticketId: id, userId: auth.userId!, readAt: changedAt },
        update: { readAt: changedAt },
      });
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'SUPPORT_TICKET_UPDATED',
        targetType: 'SUPPORT_TICKET',
        targetId: id,
        companyId: current.companyId,
        summary: `Memperbarui tiket ${current.ticketNumber}`,
        changes: {
          before: {
            status: current.status,
            assignedToId: current.assignedToId,
          },
          after: {
            status: updated.status,
            assignedToId: updated.assignedToId,
          },
        },
      });
      return updated;
    });

    if (hasStatus && current.status !== saved.status) {
      const mailResult = await notifyCustomerOfSupportReply({
        ticket: saved,
        customerEmail: current.createdBy.email,
        customerName: current.createdBy.name,
      });
      warnSupportEmailFailure(`perubahan status ${saved.ticketNumber}`, mailResult);
    }
    return NextResponse.json(saved);
  } catch (error) {
    console.error('PATCH /api/admin/support/tickets/[id]', error);
    return NextResponse.json({ error: 'Gagal memperbarui tiket support' }, { status: 500 });
  }
}
