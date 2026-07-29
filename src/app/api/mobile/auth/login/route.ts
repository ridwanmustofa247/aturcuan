import { NextRequest, NextResponse } from 'next/server';
import { enforceRateLimits, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';
import {
  authenticateCredentials,
  createMobileSession,
  createMobileTwoFactorChallenge,
  mobileDeviceFromHeaders,
  mobileUserPayload,
} from '@/lib/mobile-auth';
import { markTwoFactorVerified } from '@/lib/two-factor';
import { ensureSuperAdminFlag } from '@/lib/admin';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password) {
      return NextResponse.json({ error: 'Email dan password wajib diisi' }, { status: 400 });
    }

    const limited = enforceRateLimits(
      [`ip:${getClientIp(req)}`, `email:${email}`],
      RATE_LIMITS.login,
      'Terlalu banyak percobaan login. Silakan coba lagi nanti.',
    );
    if (limited) return limited;

    const user = await authenticateCredentials(email, password);
    if (!user) {
      return NextResponse.json({ error: 'Email atau password salah' }, { status: 401 });
    }

    const device = mobileDeviceFromHeaders(req.headers);
    if (user.twoFactorEnabled) {
      return NextResponse.json(await createMobileTwoFactorChallenge(user.id, device));
    }

    await markTwoFactorVerified(user.id);
    await ensureSuperAdminFlag(user.id, user.email);
    const session = await createMobileSession(user.id, device);
    const payload = await mobileUserPayload(user.id);
    return NextResponse.json({ ...session.tokens, ...payload, deviceSessionId: session.deviceSessionId });
  } catch (error) {
    console.error('POST /api/mobile/auth/login', error);
    return NextResponse.json({ error: 'Gagal masuk. Silakan coba lagi.' }, { status: 400 });
  }
}
