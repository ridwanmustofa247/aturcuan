import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';
import { workspaceTicketWhere } from '@/lib/support';

type ReadRouteContext = { params: Promise<{ id: string }> };

export async function POST(_req: Request, context: ReadRouteContext) {
  try {
    const access = await requireCompanyAccess({ write: true, allowViewerWrite: true });
    if (!access.ok) return access.response;
    const { companyId, userId, role } = access.auth;
    const { id } = await context.params;
    const ticket = await prisma.supportTicket.findFirst({
      where: { id, ...workspaceTicketWhere({ companyId, userId, role }) },
      select: { id: true, lastMessageAt: true },
    });
    if (!ticket) return NextResponse.json({ error: 'Tiket tidak ditemukan' }, { status: 404 });
    await prisma.supportTicketRead.upsert({
      where: { ticketId_userId: { ticketId: id, userId } },
      create: { ticketId: id, userId, readAt: ticket.lastMessageAt },
      update: { readAt: ticket.lastMessageAt },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('POST /api/support/tickets/[id]/read', error);
    return NextResponse.json({ error: 'Gagal memperbarui status baca' }, { status: 500 });
  }
}
