import { NextRequest, NextResponse } from 'next/server';
import { enforceRateLimits, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';
import {
  createMobileSession,
  createMobileTwoFactorChallenge,
  mobileDeviceFromHeaders,
  mobileUserPayload,
  resolveNativeIdentity,
  verifyNativeIdentityToken,
} from '@/lib/mobile-auth';
import { markTwoFactorVerified } from '@/lib/two-factor';
import { ensureSuperAdminFlag } from '@/lib/admin';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const provider = body.provider === 'APPLE' ? 'APPLE' : body.provider === 'GOOGLE' ? 'GOOGLE' : null;
    const identityToken = typeof body.identityToken === 'string' ? body.identityToken : '';
    if (!provider || !identityToken) {
      return NextResponse.json({ error: 'Data login sosial tidak valid' }, { status: 400 });
    }

    const limited = enforceRateLimits([`ip:${getClientIp(req)}`], RATE_LIMITS.login);
    if (limited) return limited;

    const identity = await verifyNativeIdentityToken(provider, identityToken, {
      email: typeof body.email === 'string' ? body.email : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
    });
    if (!identity) {
      return NextResponse.json({ error: 'Identitas login tidak dapat diverifikasi' }, { status: 401 });
    }

    const user = await resolveNativeIdentity(identity);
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
    console.error('POST /api/mobile/auth/social', error);
    return NextResponse.json({ error: 'Login sosial gagal. Silakan coba lagi.' }, { status: 400 });
  }
}
