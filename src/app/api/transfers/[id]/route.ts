import { NextResponse } from 'next/server';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { deleteAccountTransfer } from '@/lib/transfers';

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

    const result = await deleteAccountTransfer(companyId, id);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      );
    }

    return NextResponse.json({ message: 'Transfer berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
