import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';
import {
  canAdminReplyToSupportTicket,
  isSupportStatus,
  SUPPORT_FORM_MAX_BYTES,
  ticketStateForAdminStatus,
  validateSupportMessage,
} from '@/lib/support';
import {
  cleanupSupportAttachments,
  saveSupportAttachments,
  validateSupportAttachments,
} from '@/lib/support-attachments';
import {
  notifyCustomerOfSupportReply,
  warnSupportEmailFailure,
} from '@/lib/support-email';

export const runtime = 'nodejs';

type AdminMessageRouteContext = { params: Promise<{ id: string }> };

export async function POST(
  req: Request,
  context: AdminMessageRouteContext
) {
  let storedKeys: string[] = [];
  try {
    const auth = await requireAdminPermission('support_tickets.manage');
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > SUPPORT_FORM_MAX_BYTES) {
      return NextResponse.json({ error: 'Total pesan dan lampiran maksimal 10 MB' }, { status: 413 });
    }
    const { id } = await context.params;
    const ticket = await prisma.supportTicket.findUnique({
      where: { id },
      include: { createdBy: { select: { name: true, email: true } } },
    });
    if (!ticket) return NextResponse.json({ error: 'Tiket tidak ditemukan' }, { status: 404 });
    if (!canAdminReplyToSupportTicket({
      role: auth.adminRole!,
      actorUserId: auth.userId!,
      assignedToId: ticket.assignedToId,
    })) {
      return NextResponse.json(
        { error: 'Anda tidak dapat membalas tiket yang ditangani petugas lain' },
        { status: auth.adminRole === 'SUPPORT' ? 409 : 403 }
      );
    }

    const form = await req.formData();
    const messageResult = validateSupportMessage(form.get('message'));
    if (!messageResult.ok) {
      return NextResponse.json({ error: messageResult.error }, { status: 400 });
    }
    const requestedStatus = form.get('status');
    const status = isSupportStatus(requestedStatus) ? requestedStatus : 'WAITING_USER';
    const files = form
      .getAll('attachments')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const validatedFiles = await validateSupportAttachments(files);
    const messageId = crypto.randomUUID();
    const stored = await saveSupportAttachments(ticket.id, messageId, validatedFiles);
    storedKeys = stored.map(({ storageKey }) => storageKey);
    const state = ticketStateForAdminStatus(status);
    const result = await prisma.$transaction(async (tx) => {
      const message = await tx.supportMessage.create({
        data: {
          id: messageId,
          ticketId: ticket.id,
          authorId: auth.userId!,
          authorRole: 'SUPPORT',
          body: messageResult.value,
          createdAt: state.lastMessageAt,
          attachments: {
            create: stored.map(({ storageKey, originalName, mimeType, sizeBytes }) => ({
              storageKey,
              originalName,
              mimeType,
              sizeBytes,
            })),
          },
        },
        include: {
          attachments: true,
          author: { select: { id: true, name: true, email: true } },
        },
      });
      const updatedTicket = await tx.supportTicket.update({
        where: { id: ticket.id },
        data: {
          ...state,
          assignedToId: ticket.assignedToId || auth.userId,
        },
      });
      await tx.supportTicketRead.upsert({
        where: { ticketId_userId: { ticketId: ticket.id, userId: auth.userId! } },
        create: { ticketId: ticket.id, userId: auth.userId!, readAt: state.lastMessageAt },
        update: { readAt: state.lastMessageAt },
      });
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'SUPPORT_TICKET_REPLIED',
        targetType: 'SUPPORT_TICKET',
        targetId: ticket.id,
        companyId: ticket.companyId,
        summary: `Membalas tiket ${ticket.ticketNumber}`,
        changes: {
          before: { status: ticket.status, assignedToId: ticket.assignedToId },
          after: { status: updatedTicket.status, assignedToId: updatedTicket.assignedToId },
        },
      });
      return { message, ticket: updatedTicket };
    });
    storedKeys = [];

    const mailResult = await notifyCustomerOfSupportReply({
      ticket: result.ticket,
      customerEmail: ticket.createdBy.email,
      customerName: ticket.createdBy.name,
      message: messageResult.value,
    });
    warnSupportEmailFailure(`balasan support ${ticket.ticketNumber}`, mailResult);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (storedKeys.length) await cleanupSupportAttachments(storedKeys);
    const message = error instanceof Error ? error.message : 'Gagal mengirim balasan';
    console.error('POST /api/admin/support/tickets/[id]/messages', error);
    const isValidation =
      message.includes('lampiran') ||
      message.includes('Lampiran') ||
      message.includes('gambar') ||
      message.includes('PDF') ||
      message.includes('ukuran');
    return NextResponse.json(
      { error: isValidation ? message : 'Gagal mengirim balasan' },
      { status: isValidation ? 400 : 500 }
    );
  }
}
