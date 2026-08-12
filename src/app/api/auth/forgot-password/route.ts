import { NextResponse } from 'next/server';
import { requestPasswordReset } from '@/lib/password-reset';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Email tidak valid' }, { status: 400 });
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `email:${email}`],
      RATE_LIMITS.otpSend,
      'Terlalu banyak permintaan reset password. Silakan coba lagi nanti.'
    );
    if (limited) return limited;

    const result = await requestPasswordReset(email);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim kode verifikasi';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
