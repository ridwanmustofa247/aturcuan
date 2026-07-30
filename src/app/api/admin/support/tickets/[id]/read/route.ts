import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { prisma } from '@/lib/prisma';

type AdminReadRouteContext = { params: Promise<{ id: string }> };

export async function POST(
  _req: Request,
  context: AdminReadRouteContext
) {
  try {
    const auth = await requireAdminPermission('support_tickets.read');
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { id } = await context.params;
    const ticket = await prisma.supportTicket.findUnique({
      where: { id },
      select: { id: true, lastMessageAt: true },
    });
    if (!ticket) return NextResponse.json({ error: 'Tiket tidak ditemukan' }, { status: 404 });
    await prisma.supportTicketRead.upsert({
      where: { ticketId_userId: { ticketId: id, userId: auth.userId! } },
      create: { ticketId: id, userId: auth.userId!, readAt: ticket.lastMessageAt },
      update: { readAt: ticket.lastMessageAt },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('POST /api/admin/support/tickets/[id]/read', error);
    return NextResponse.json({ error: 'Gagal memperbarui status baca' }, { status: 500 });
  }
}
