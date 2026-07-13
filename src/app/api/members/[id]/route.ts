import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    if ((session.user as any).role !== 'OWNER' && (session.user as any).role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const { id } = await params;

    const body = await req.json();
    const { role } = body;

    const member = await prisma.member.updateMany({
      where: { id, companyId, role: { not: 'OWNER' } }, // Can't change owner role here
      data: { role }
    });

    if (member.count === 0) {
      return NextResponse.json({ error: 'Anggota tidak ditemukan atau tidak bisa diubah' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    if ((session.user as any).role !== 'OWNER' && (session.user as any).role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const { id } = await params;

    const member = await prisma.member.deleteMany({
      where: { id, companyId, role: { not: 'OWNER' } }, // Can't delete owner
    });

    if (member.count === 0) {
      return NextResponse.json({ error: 'Anggota tidak ditemukan atau tidak bisa dihapus' }, { status: 404 });
    }

    return NextResponse.json({ message: 'Anggota berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
