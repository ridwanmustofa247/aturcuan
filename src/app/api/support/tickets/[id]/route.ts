import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';
import { SUPPORT_CATEGORIES, SUPPORT_STATUSES, workspaceTicketWhere } from '@/lib/support';

export const dynamic = 'force-dynamic';

type TicketRouteContext = { params: Promise<{ id: string }> };

export async function GET(_req: Request, context: TicketRouteContext) {
  try {
    const access = await requireCompanyAccess();
    if (!access.ok) return access.response;
    const { companyId, userId, role } = access.auth;
    const { id } = await context.params;
    const ticket = await prisma.supportTicket.findFirst({
      where: {
        id,
        ...workspaceTicketWhere({ companyId, userId, role }),
      },
      include: {
        company: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } },
        reads: { where: { userId }, select: { readAt: true } },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            author: { select: { id: true, name: true } },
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
    if (!ticket) {
      return NextResponse.json({ error: 'Tiket tidak ditemukan' }, { status: 404 });
    }
    const { reads, messages, ...rest } = ticket;
    return NextResponse.json({
      ...rest,
      unread: !reads[0]?.readAt || reads[0].readAt < ticket.lastMessageAt,
      messages: messages.map((message) => ({
        ...message,
        author: message.authorRole === 'SUPPORT'
          ? { id: null, name: 'Tim AturCuan' }
          : message.author,
      })),
      categories: SUPPORT_CATEGORIES,
      statuses: SUPPORT_STATUSES,
    });
  } catch (error) {
    console.error('GET /api/support/tickets/[id]', error);
    return NextResponse.json({ error: 'Gagal memuat detail tiket' }, { status: 500 });
  }
}
