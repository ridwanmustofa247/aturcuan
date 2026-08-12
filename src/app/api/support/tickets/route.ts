import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';
import { getEffectivePlanForCompany } from '@/lib/subscription/service';
import {
  generateSupportTicketNumber,
  isSupportCategory,
  priorityForPlan,
  SUPPORT_CATEGORIES,
  SUPPORT_FORM_MAX_BYTES,
  SUPPORT_STATUSES,
  validateSupportMessage,
  validateSupportSubject,
  workspaceTicketWhere,
} from '@/lib/support';
import {
  cleanupSupportAttachments,
  saveSupportAttachments,
  validateSupportAttachments,
} from '@/lib/support-attachments';
import {
  notifySupportOfNewTicket,
  warnSupportEmailFailure,
} from '@/lib/support-email';
import {
  enforceRateLimitsAsync,
  getClientIp,
  type RateLimitConfig,
} from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CREATE_TICKET_LIMIT = {
  name: 'support-ticket-create',
  limit: 5,
  windowMs: 60 * 60 * 1000,
} satisfies RateLimitConfig;

function tooLarge(req: Request) {
  const contentLength = Number(req.headers.get('content-length') || 0);
  return Number.isFinite(contentLength) && contentLength > SUPPORT_FORM_MAX_BYTES;
}

export async function GET() {
  try {
    const access = await requireCompanyAccess();
    if (!access.ok) return access.response;
    const { companyId, userId, role } = access.auth;
    const items = await prisma.supportTicket.findMany({
      where: workspaceTicketWhere({ companyId, userId, role }),
      include: {
        createdBy: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
        reads: { where: { userId }, select: { readAt: true } },
        _count: { select: { messages: true } },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({
      items: items.map(({ reads, ...ticket }) => ({
        ...ticket,
        unread: !reads[0]?.readAt || reads[0].readAt < ticket.lastMessageAt,
      })),
      categories: SUPPORT_CATEGORIES,
      statuses: SUPPORT_STATUSES,
    });
  } catch (error) {
    console.error('GET /api/support/tickets', error);
    return NextResponse.json(
      { error: 'Gagal memuat tiket bantuan', code: 'SUPPORT_TICKETS_FAILED' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  let storedKeys: string[] = [];
  try {
    const access = await requireCompanyAccess({ write: true, allowViewerWrite: true });
    if (!access.ok) return access.response;
    const { companyId, userId } = access.auth;
    const limited = await enforceRateLimitsAsync(
      [`user:${userId}`, `ip:${getClientIp(req)}`],
      CREATE_TICKET_LIMIT,
      'Batas pembuatan tiket tercapai. Silakan coba lagi dalam satu jam.'
    );
    if (limited) return limited;
    if (tooLarge(req)) {
      return NextResponse.json({ error: 'Total formulir dan lampiran maksimal 10 MB' }, { status: 413 });
    }

    const form = await req.formData();
    const category = form.get('category');
    const subjectResult = validateSupportSubject(form.get('subject'));
    const messageResult = validateSupportMessage(form.get('message'));
    if (!isSupportCategory(category)) {
      return NextResponse.json({ error: 'Kategori tiket tidak valid' }, { status: 400 });
    }
    if (!subjectResult.ok) {
      return NextResponse.json({ error: subjectResult.error }, { status: 400 });
    }
    if (!messageResult.ok) {
      return NextResponse.json({ error: messageResult.error }, { status: 400 });
    }

    const files = form
      .getAll('attachments')
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const validatedFiles = await validateSupportAttachments(files);
    const ticketId = crypto.randomUUID();
    const messageId = crypto.randomUUID();
    const stored = await saveSupportAttachments(ticketId, messageId, validatedFiles);
    storedKeys = stored.map(({ storageKey }) => storageKey);

    const [plan, company, creator] = await Promise.all([
      getEffectivePlanForCompany(companyId),
      prisma.company.findUnique({ where: { id: companyId }, select: { name: true } }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true },
      }),
    ]);
    if (!company || !creator) {
      await cleanupSupportAttachments(storedKeys);
      return NextResponse.json({ error: 'Data pengguna atau workspace tidak ditemukan' }, { status: 404 });
    }

    const now = new Date();
    const ticket = await prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          id: ticketId,
          ticketNumber: generateSupportTicketNumber(),
          companyId,
          createdById: userId,
          category,
          subject: subjectResult.value,
          priority: priorityForPlan(plan),
          waitingSince: now,
          lastMessageAt: now,
          messages: {
            create: {
              id: messageId,
              authorId: userId,
              authorRole: 'CUSTOMER',
              body: messageResult.value,
              createdAt: now,
              attachments: {
                create: stored.map(({ storageKey, originalName, mimeType, sizeBytes }) => ({
                  storageKey,
                  originalName,
                  mimeType,
                  sizeBytes,
                })),
              },
            },
          },
          reads: { create: { userId, readAt: now } },
        },
        include: {
          createdBy: { select: { id: true, name: true } },
          assignedTo: { select: { id: true, name: true } },
          _count: { select: { messages: true } },
        },
      });
      return created;
    });
    storedKeys = [];

    const mailResult = await notifySupportOfNewTicket({
      ticket,
      customerName: creator.name,
      customerEmail: creator.email,
      companyName: company.name,
      message: messageResult.value,
    });
    warnSupportEmailFailure(`tiket baru ${ticket.ticketNumber}`, mailResult);
    return NextResponse.json({ ...ticket, unread: false }, { status: 201 });
  } catch (error) {
    if (storedKeys.length) await cleanupSupportAttachments(storedKeys);
    const message = error instanceof Error ? error.message : 'Gagal membuat tiket bantuan';
    console.error('POST /api/support/tickets', error);
    const isValidation =
      message.includes('lampiran') ||
      message.includes('Lampiran') ||
      message.includes('gambar') ||
      message.includes('PDF') ||
      message.includes('ukuran');
    return NextResponse.json(
      { error: isValidation ? message : 'Gagal membuat tiket bantuan' },
      { status: isValidation ? 400 : 500 }
    );
  }
}
