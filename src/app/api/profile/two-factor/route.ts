import { NextRequest, NextResponse } from 'next/server';
import {
  issueTwoFactorCode,
  setTwoFactorEnabled,
  verifyTwoFactorCode,
  grantSensitiveAccess,
} from '@/lib/two-factor';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/api-auth';
import { enforceRateLimits, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

async function getSessionUser() {
  const authResult = await requireSession();
  if (!authResult.ok) return null;
  return { session: authResult.auth.session, userId: authResult.auth.userId };
}

export async function GET() {
  try {
    const ctx = await getSessionUser();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { twoFactorEnabled: true, email: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({
      twoFactorEnabled: user.twoFactorEnabled,
      email: user.email,
    });
  } catch (error) {
    console.error('GET /api/profile/two-factor', error);
    return NextResponse.json({ error: 'Gagal memuat status 2FA' }, { status: 500 });
  }
}

/** Send OTP to enable or disable 2FA */
export async function POST(req: NextRequest) {
  try {
    const ctx = await getSessionUser();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const limited = enforceRateLimits(
      [`ip:${ip}`, `user:${ctx.userId}`],
      RATE_LIMITS.otpSend
    );
    if (limited) return limited;

    const body = await req.json().catch(() => ({}));
    const action = body.action === 'disable' ? 'disable' : 'enable';

    const user = await prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { twoFactorEnabled: true },
    });

    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    if (action === 'enable' && user.twoFactorEnabled) {
      return NextResponse.json({ error: 'Autentikasi 2 langkah sudah aktif' }, { status: 400 });
    }

    if (action === 'disable' && !user.twoFactorEnabled) {
      return NextResponse.json({ error: 'Autentikasi 2 langkah belum aktif' }, { status: 400 });
    }

    const result = await issueTwoFactorCode(ctx.userId, action);
    return NextResponse.json({ ...result, action });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim kode verifikasi';
    console.error('POST /api/profile/two-factor', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/** Confirm OTP and enable/disable 2FA */
export async function PUT(req: NextRequest) {
  try {
    const ctx = await getSessionUser();
    if (!ctx) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const limited = enforceRateLimits(
      [`ip:${ip}`, `user:${ctx.userId}`],
      RATE_LIMITS.otpVerify
    );
    if (limited) return limited;

    const body = await req.json();
    const action = body.action === 'disable' ? 'disable' : 'enable';
    const code = typeof body.code === 'string' ? body.code.trim() : '';

    if (!code) {
      return NextResponse.json({ error: 'Kode verifikasi wajib diisi' }, { status: 400 });
    }

    await verifyTwoFactorCode(ctx.userId, code);
    const updated = await setTwoFactorEnabled(ctx.userId, action === 'enable');
    const sensitiveUntil = await grantSensitiveAccess(ctx.userId);

    return NextResponse.json({
      success: true,
      twoFactorEnabled: updated.twoFactorEnabled,
      sensitiveUntil,
      message:
        action === 'enable'
          ? 'Autentikasi 2 langkah berhasil diaktifkan'
          : 'Autentikasi 2 langkah dinonaktifkan',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengubah setelan 2FA';
    console.error('PUT /api/profile/two-factor', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
