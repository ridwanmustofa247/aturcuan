import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import {
  assignEmailVerificationToken,
  sendVerificationEmail,
} from '@/lib/email-verification';
import { prisma } from '@/lib/prisma';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission('user_security.manage');
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, password: true, emailVerified: true },
    });
    if (!user) {
      return NextResponse.json(
        { error: 'User tidak ditemukan', code: 'USER_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (!user.password) {
      return NextResponse.json(
        { error: 'Akun login sosial tidak memerlukan verifikasi email ini', code: 'SOCIAL_LOGIN' },
        { status: 409 }
      );
    }
    if (user.emailVerified) {
      return NextResponse.json(
        { error: 'Email user sudah terverifikasi', code: 'ALREADY_VERIFIED' },
        { status: 409 }
      );
    }

    const limited = await enforceRateLimitsAsync(
      [`admin:${auth.userId}`, `target:${id}`, `ip:${getClientIp(req)}`],
      RATE_LIMITS.otpSend,
      'Terlalu banyak permintaan email verifikasi. Silakan coba lagi nanti.'
    );
    if (limited) return limited;

    const token = await prisma.$transaction(async (tx) => {
      const createdToken = await assignEmailVerificationToken(id, tx);
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'USER_VERIFICATION_RESENT',
        targetType: 'USER',
        targetId: id,
        summary: `Mengirim ulang verifikasi email untuk ${user.email}`,
        changes: { email: user.email },
      });
      return createdToken;
    });
    const sent = await sendVerificationEmail(user.email, user.name, token);
    return NextResponse.json({
      ok: true,
      emailSent: sent.sent,
      message: sent.sent
        ? 'Email verifikasi berhasil dikirim'
        : 'Permintaan tercatat, tetapi layanan email belum tersedia',
    });
  } catch (error) {
    console.error('POST /api/admin/users/[id]/resend-verification', error);
    return NextResponse.json(
      { error: 'Gagal mengirim ulang verifikasi', code: 'RESEND_VERIFICATION_FAILED' },
      { status: 500 }
    );
  }
}
