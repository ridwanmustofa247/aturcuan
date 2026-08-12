import { NextRequest, NextResponse } from 'next/server';
// @ts-ignore
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { isEmailVerified } from '@/lib/email-verification';
import { issueTwoFactorCode } from '@/lib/two-factor';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

const DUMMY_PASSWORD_HASH =
  '$2b$10$oy3ebBMc0.PPJrodYT8IZ.Xuu0c7GNFtuAlmkGJ7eneCzRIGnktDi';

/**
 * Validate email/password and start 2FA challenge when enabled.
 * Used by login UI before calling NextAuth signIn.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return NextResponse.json({ error: 'Email dan password harus diisi' }, { status: 400 });
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `email:${email}`],
      RATE_LIMITS.login,
      'Terlalu banyak percobaan login. Silakan coba lagi nanti.'
    );
    if (limited) return limited;

    const user = await prisma.user.findUnique({ where: { email } });
    const valid = await bcrypt.compare(
      password.length <= 128 ? password : '',
      user?.password || DUMMY_PASSWORD_HASH,
    );
    if (!user || !user.password || !valid) {
      return NextResponse.json({ error: 'Email atau password salah' }, { status: 400 });
    }

    if (!isEmailVerified(user)) {
      return NextResponse.json(
        {
          error:
            'Email belum diverifikasi. Silakan cek inbox Anda atau kirim ulang email verifikasi.',
        },
        { status: 400 }
      );
    }

    if (!user.twoFactorEnabled) {
      return NextResponse.json({ requires2FA: false });
    }

    const sendLimited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `user:${user.id}`],
      RATE_LIMITS.otpSend,
      'Terlalu banyak permintaan kode verifikasi. Silakan coba lagi nanti.'
    );
    if (sendLimited) return sendLimited;

    const result = await issueTwoFactorCode(user.id, 'login');
    return NextResponse.json({
      requires2FA: true,
      message: result.message,
      emailSent: result.emailSent,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memverifikasi login';
    console.error('POST /api/auth/2fa/challenge', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
