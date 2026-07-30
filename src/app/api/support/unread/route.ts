import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';
import { isUnread, workspaceTicketWhere } from '@/lib/support';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const access = await requireCompanyAccess();
    if (!access.ok) return access.response;
    const { companyId, userId, role } = access.auth;
    const tickets = await prisma.supportTicket.findMany({
      where: workspaceTicketWhere({ companyId, userId, role }),
      select: {
        lastMessageAt: true,
        reads: { where: { userId }, select: { readAt: true } },
      },
    });
    return NextResponse.json({
      count: tickets.filter((ticket) => isUnread(ticket.reads[0]?.readAt, ticket.lastMessageAt)).length,
    });
  } catch (error) {
    console.error('GET /api/support/unread', error);
    return NextResponse.json({ error: 'Gagal memuat tiket belum dibaca' }, { status: 500 });
  }
}

