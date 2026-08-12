import { NextRequest, NextResponse } from 'next/server';
import {
  issueTwoFactorCode,
  verifyTwoFactorCode,
  grantSensitiveAccess,
} from '@/lib/two-factor';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/api-auth';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

async function getSessionUser() {
  const authResult = await requireSession();
  if (!authResult.ok) return null;
  return { userId: authResult.auth.userId, session: authResult.auth.session };
}

/** Send OTP for a sensitive action (delete, etc.) */
export async function POST(req: NextRequest) {
  try {
    const ctx = await getSessionUser();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `user:${ctx.userId}`],
      RATE_LIMITS.otpSend
    );
    if (limited) return limited;

    const user = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { twoFactorEnabled: true },
    });

    if (!user?.twoFactorEnabled) {
      return NextResponse.json({ error: 'Autentikasi 2 langkah tidak aktif' }, { status: 400 });
    }

    const result = await issueTwoFactorCode(ctx.userId, 'sensitive');
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim kode verifikasi';
    console.error('POST /api/profile/two-factor/confirm-sensitive', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/** Verify OTP and grant sensitive access in DB */
export async function PUT(req: NextRequest) {
  try {
    const ctx = await getSessionUser();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `user:${ctx.userId}`],
      RATE_LIMITS.otpVerify
    );
    if (limited) return limited;

    const user = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { twoFactorEnabled: true },
    });

    if (!user?.twoFactorEnabled) {
      return NextResponse.json({ error: 'Autentikasi 2 langkah tidak aktif' }, { status: 400 });
    }

    const body = await req.json();
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!code) {
      return NextResponse.json({ error: 'Kode verifikasi wajib diisi' }, { status: 400 });
    }

    await verifyTwoFactorCode(ctx.userId, code);
    const sensitiveUntil = await grantSensitiveAccess(ctx.userId, ctx.session);

    return NextResponse.json({
      success: true,
      sensitiveUntil,
      message: 'Konfirmasi berhasil. Anda dapat melanjutkan aksi penting.',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memverifikasi kode';
    console.error('PUT /api/profile/two-factor/confirm-sensitive', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
