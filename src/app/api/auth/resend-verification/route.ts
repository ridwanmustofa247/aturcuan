import { NextResponse } from 'next/server';
import { resendVerificationEmail } from '@/lib/email-verification';
import { enforceRateLimits, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!email) {
      return NextResponse.json({ error: 'Email wajib diisi' }, { status: 400 });
    }

    const ip = getClientIp(req);
    const limited = enforceRateLimits(
      [`ip:${ip}`, `email:${email}`],
      RATE_LIMITS.otpSend,
      'Terlalu banyak permintaan email verifikasi. Silakan coba lagi nanti.'
    );
    if (limited) return limited;

    const result = await resendVerificationEmail(email);

    return NextResponse.json({
      message: result.sent
        ? 'Email verifikasi telah dikirim ulang'
        : 'SMTP belum dikonfigurasi. Gunakan link verifikasi dari log server untuk development.',
      email: result.email,
      emailSent: result.sent,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim email verifikasi';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
