import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess, isAssignableRole } from '@/lib/api-auth';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER', 'ADMIN'] });
    if (!authResult.ok) return authResult.response;
    const { companyId, role } = authResult.auth;
    const { id } = await params;

    const body = await req.json();
    const { role: nextRole } = body;

    if (typeof nextRole !== 'string' || !isAssignableRole(nextRole)) {
      return NextResponse.json({ error: 'Role tidak valid' }, { status: 400 });
    }

    if (nextRole === 'ADMIN' && role !== 'OWNER') {
      return NextResponse.json({ error: 'Hanya owner yang dapat menetapkan Admin' }, { status: 403 });
    }

    const member = await prisma.member.updateMany({
      where: { id, companyId, role: { not: 'OWNER' } }, // Can't change owner role here
      data: { role: nextRole }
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
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER', 'ADMIN'] });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;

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
