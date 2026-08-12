import { NextRequest, NextResponse } from 'next/server';
import {
  getSensitiveUntilISO,
  issueTwoFactorCode,
  issueTwoFactorCodeByEmail,
  verifyTwoFactorCode,
  grantSensitiveAccess,
  markTwoFactorVerified,
  getSessionId,
} from '@/lib/two-factor';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/api-auth';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';
import { createTwoFactorSessionProof } from '@/lib/two-factor-session-proof';

/**
 * Resend login OTP (by email while pending), or session-based OTP for Google verify page.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body.email === 'string' ? body.email.toLowerCase().trim() : '';
    const ip = getClientIp(req);

    const authResult = await requireSession({ allowUnverifiedTwoFactor: true });
    if (authResult.ok) {
      const user = await prisma.user.findUnique({
        where: { id: authResult.auth.userId },
        select: { twoFactorEnabled: true, email: true },
      });
      if (!user?.twoFactorEnabled) {
        return NextResponse.json({ error: 'Autentikasi 2 langkah tidak aktif' }, { status: 400 });
      }
      const limited = await enforceRateLimitsAsync(
        [`ip:${ip}`, `user:${authResult.auth.userId}`],
        RATE_LIMITS.otpSend
      );
      if (limited) return limited;

      const result = await issueTwoFactorCode(authResult.auth.userId, 'login');
      return NextResponse.json(result);
    }

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Email tidak valid' }, { status: 400 });
    }

    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `email:${email}`],
      RATE_LIMITS.otpSend
    );
    if (limited) return limited;

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, twoFactorEnabled: true },
    });

    // Always return the same body for this unauthenticated flow. The email and
    // 2FA state must not be usable to enumerate accounts.
    if (user?.twoFactorEnabled) {
      try {
        await issueTwoFactorCodeByEmail(email, 'login');
      } catch (error) {
        console.error('Unauthenticated 2FA email delivery failed', error);
      }
    }

    return NextResponse.json({
      message: 'Jika akun memerlukan verifikasi, kode telah dikirim ke email Anda.',
      emailSent: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim kode verifikasi';
    console.error('POST /api/auth/2fa/send', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * Verify login OTP for Google flow (already has session pending 2FA).
 */
export async function PUT(req: NextRequest) {
  try {
    const authResult = await requireSession({ allowUnverifiedTwoFactor: true });
    if (!authResult.ok) return authResult.response;

    const userId = authResult.auth.userId;
    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `user:${userId}`],
      RATE_LIMITS.otpVerify
    );
    if (limited) return limited;

    const body = await req.json();
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!code) {
      return NextResponse.json({ error: 'Kode verifikasi wajib diisi' }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { twoFactorEnabled: true },
    });

    if (!user?.twoFactorEnabled) {
      await markTwoFactorVerified(userId);
      return NextResponse.json({
        success: true,
        twoFactorVerified: true,
        sessionProof: await createTwoFactorSessionProof(userId, getSessionId(authResult.auth.session)),
        sensitiveUntil: getSensitiveUntilISO(),
      });
    }

    await verifyTwoFactorCode(userId, code);
    const sensitiveUntil = await grantSensitiveAccess(userId, authResult.auth.session);
    await markTwoFactorVerified(userId);

    return NextResponse.json({
      success: true,
      twoFactorVerified: true,
      sessionProof: await createTwoFactorSessionProof(userId, getSessionId(authResult.auth.session)),
      sensitiveUntil,
      message: 'Verifikasi berhasil',
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memverifikasi kode';
    console.error('PUT /api/auth/2fa/send', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
