import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';
import {
  nextTicketStateAfterCustomerReply,
  SUPPORT_FORM_MAX_BYTES,
  validateSupportMessage,
  workspaceTicketWhere,
} from '@/lib/support';
import {
  cleanupSupportAttachments,
  saveSupportAttachments,
  validateSupportAttachments,
} from '@/lib/support-attachments';
import {
  notifySupportOfCustomerReply,
  warnSupportEmailFailure,
} from '@/lib/support-email';
import {
  enforceRateLimitsAsync,
  getClientIp,
  type RateLimitConfig,
} from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REPLY_LIMIT = {
  name: 'support-ticket-reply',
  limit: 30,
  windowMs: 60 * 60 * 1000,
} satisfies RateLimitConfig;

type MessageRouteContext = { params: Promise<{ id: string }> };

export async function POST(req: Request, context: MessageRouteContext) {
  let storedKeys: string[] = [];
  try {
    const access = await requireCompanyAccess({ write: true, allowViewerWrite: true });
    if (!access.ok) return access.response;
    const { companyId, userId, role } = access.auth;
    const limited = await enforceRateLimitsAsync(
      [`user:${userId}`, `ip:${getClientIp(req)}`],
      REPLY_LIMIT,
      'Batas balasan tiket tercapai. Silakan coba lagi nanti.'
    );
    if (limited) return limited;
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (Number.isFinite(contentLength) && contentLength > SUPPORT_FORM_MAX_BYTES) {
      return NextResponse.json({ error: 'Total pesan dan lampiran maksimal 12 MB' }, { status: 413 });
    }
    const { id } = await context.params;
    const ticket = await prisma.supportTicket.findFirst({
      where: { id, ...workspaceTicketWhere({ companyId, userId, role }) },
      include: {
        createdBy: { select: { name: true, email: true } },
        assignedTo: { select: { email: true } },
      },
    });
    if (!ticket) return NextResponse.json({ error: 'Tiket tidak ditemukan' }, { status: 404 });

    const form = await req.formData();
    const messageResult = validateSupportMessage(form.get('message'));
    if (!messageResult.ok) {
      return NextResponse.json({ error: messageResult.error }, { status: 400 });
    }
    const files = form
      .getAll('attachments')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const validatedFiles = await validateSupportAttachments(files);
    const messageId = crypto.randomUUID();
    const stored = await saveSupportAttachments(ticket.id, messageId, validatedFiles);
    storedKeys = stored.map(({ storageKey }) => storageKey);
    const state = nextTicketStateAfterCustomerReply();
    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.supportMessage.create({
        data: {
          id: messageId,
          ticketId: ticket.id,
          authorId: userId,
          authorRole: 'CUSTOMER',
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
        include: { attachments: true },
      });
      await tx.supportTicket.update({ where: { id: ticket.id }, data: state });
      await tx.supportTicketRead.upsert({
        where: { ticketId_userId: { ticketId: ticket.id, userId } },
        create: { ticketId: ticket.id, userId, readAt: state.lastMessageAt },
        update: { readAt: state.lastMessageAt },
      });
      return created;
    });
    storedKeys = [];
    const author = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    const mailResult = await notifySupportOfCustomerReply({
      ticket: { ...ticket, status: 'OPEN' },
      customerName: author?.name || 'Pengguna AturCuan',
      message: messageResult.value,
      assignedEmail: ticket.assignedTo?.email,
    });
    warnSupportEmailFailure(`balasan pengguna ${ticket.ticketNumber}`, mailResult);
    return NextResponse.json(message, { status: 201 });
  } catch (error) {
    if (storedKeys.length) await cleanupSupportAttachments(storedKeys);
    const message = error instanceof Error ? error.message : 'Gagal mengirim balasan';
    console.error('POST /api/support/tickets/[id]/messages', error);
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
