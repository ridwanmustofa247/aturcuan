import { NextRequest, NextResponse } from 'next/server';
import {
  requestPasswordChangeForUser,
  resetPasswordWithCode,
  verifyPasswordResetCode,
} from '@/lib/password-reset';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/api-auth';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

async function getSessionUserId() {
  const authResult = await requireSession();
  if (!authResult.ok) return null;
  return authResult.auth.userId;
}

export async function POST(req: NextRequest) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `user:${userId}`],
      RATE_LIMITS.otpSend
    );
    if (limited) return limited;

    const result = await requestPasswordChangeForUser(userId);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim kode verifikasi';
    console.error('POST /api/profile/password', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `user:${userId}`],
      RATE_LIMITS.otpVerify
    );
    if (limited) return limited;

    const body = await req.json();
    const action = typeof body.action === 'string' ? body.action : 'change';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, password: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    if (action === 'verify') {
      if (!code) {
        return NextResponse.json({ error: 'Kode verifikasi wajib diisi' }, { status: 400 });
      }
      const result = await verifyPasswordResetCode(user.email, code);
      return NextResponse.json(result);
    }

    if (!code || !newPassword) {
      return NextResponse.json({ error: 'Kode verifikasi dan password baru wajib diisi' }, { status: 400 });
    }

    const hadPassword = Boolean(user.password);
    await resetPasswordWithCode(user.email, code, newPassword);
    return NextResponse.json({
      success: true,
      hasPassword: true,
      message: hadPassword ? 'Password berhasil diganti' : 'Password berhasil dibuat',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengganti password';
    console.error('PUT /api/profile/password', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
