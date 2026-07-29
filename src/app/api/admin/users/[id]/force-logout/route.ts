import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission('user_security.manage', {
      requireTwoFactor: true,
    });
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    if (id === auth.userId) {
      return NextResponse.json(
        {
          error: 'Anda tidak dapat memaksa logout akun sendiri melalui panel',
          code: 'SELF_LOGOUT_FORBIDDEN',
        },
        { status: 409 }
      );
    }
    const body = await req.json().catch(() => null) as {
      reason?: string;
      confirmed?: boolean;
    } | null;
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!body?.confirmed || reason.length < 5 || reason.length > 500) {
      return NextResponse.json(
        {
          error: 'Konfirmasi dan alasan 5–500 karakter wajib diisi',
          code: 'INVALID_LOGOUT_REASON',
        },
        { status: 400 }
      );
    }
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true },
    });
    if (!user) {
      return NextResponse.json(
        { error: 'User tidak ditemukan', code: 'USER_NOT_FOUND' },
        { status: 404 }
      );
    }
    const revokedAt = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const [web, mobile] = await Promise.all([
        tx.deviceSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt },
        }),
        tx.mobileAuthSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt },
        }),
      ]);
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'USER_FORCE_LOGOUT',
        targetType: 'USER',
        targetId: id,
        summary: `Memaksa logout seluruh perangkat ${user.email}`,
        changes: {
          reason,
          webSessionsRevoked: web.count,
          mobileSessionsRevoked: mobile.count,
        },
      });
      return { web: web.count, mobile: mobile.count };
    });
    return NextResponse.json({
      ok: true,
      revokedAt,
      revoked: result,
      message: 'Seluruh sesi web dan mobile berhasil dicabut',
    });
  } catch (error) {
    console.error('POST /api/admin/users/[id]/force-logout', error);
    return NextResponse.json(
      { error: 'Gagal memaksa logout user', code: 'FORCE_LOGOUT_FAILED' },
      { status: 500 }
    );
  }
}
