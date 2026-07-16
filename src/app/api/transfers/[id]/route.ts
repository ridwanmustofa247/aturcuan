import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const sensitiveBlock = await requireSensitiveAccessForUser(userId);
    if (sensitiveBlock) return sensitiveBlock;

    const { id } = await params;

    const result = await prisma.accountTransfer.deleteMany({
      where: { id, companyId },
    });

    if (result.count === 0) {
      return NextResponse.json({ error: 'Transfer tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({ message: 'Transfer berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
