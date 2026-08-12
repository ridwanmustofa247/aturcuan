import { NextResponse } from 'next/server';
import { resetPasswordWithCode } from '@/lib/password-reset';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!email || !code || !newPassword) {
      return NextResponse.json({ error: 'Semua field wajib diisi' }, { status: 400 });
    }

    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync(
      [`ip:${ip}`, `email:${email}`],
      RATE_LIMITS.otpVerify,
      'Terlalu banyak percobaan reset password. Silakan coba lagi nanti.'
    );
    if (limited) return limited;

    const result = await resetPasswordWithCode(email, code, newPassword);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengubah password';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
