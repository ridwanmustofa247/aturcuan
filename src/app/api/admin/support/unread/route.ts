import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { isUnread } from '@/lib/support';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await requireAdminPermission('support_tickets.read');
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const tickets = await prisma.supportTicket.findMany({
      select: {
        lastMessageAt: true,
        reads: { where: { userId: auth.userId! }, select: { readAt: true } },
      },
    });
    return NextResponse.json({
      count: tickets.filter((ticket) => isUnread(ticket.reads[0]?.readAt, ticket.lastMessageAt)).length,
    });
  } catch (error) {
    console.error('GET /api/admin/support/unread', error);
    return NextResponse.json({ error: 'Gagal memuat tiket belum dibaca' }, { status: 500 });
  }
}

