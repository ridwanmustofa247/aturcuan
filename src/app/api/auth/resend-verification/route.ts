import { NextResponse } from 'next/server';
import { resendVerificationEmail } from '@/lib/email-verification';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!email) {
      return NextResponse.json({ error: 'Email wajib diisi' }, { status: 400 });
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `email:${email}`],
      RATE_LIMITS.otpSend,
      'Terlalu banyak permintaan email verifikasi. Silakan coba lagi nanti.'
    );
    if (limited) return limited;

    const result = await resendVerificationEmail(email);

    return NextResponse.json({
      message: result.message,
      emailSent: result.emailSent,
    });
  } catch (error) {
    console.error('POST /api/auth/resend-verification', error);
    return NextResponse.json(
      {
        message:
          'Jika email terdaftar dan belum diverifikasi, link verifikasi akan dikirim ke inbox Anda.',
        emailSent: false,
      },
      { status: 200 }
    );
  }
}
