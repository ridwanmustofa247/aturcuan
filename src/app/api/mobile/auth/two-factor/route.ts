import { NextRequest, NextResponse } from 'next/server';
import { completeMobileTwoFactorChallenge, mobileUserPayload } from '@/lib/mobile-auth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const challenge = typeof body.challenge === 'string' ? body.challenge : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!challenge || !/^\d{6}$/.test(code)) {
      return NextResponse.json({ error: 'Kode verifikasi tidak valid' }, { status: 400 });
    }

    const session = await completeMobileTwoFactorChallenge(challenge, code);
    if (!session) {
      return NextResponse.json({ error: 'Sesi verifikasi tidak valid atau kedaluwarsa' }, { status: 401 });
    }
    const payload = await mobileUserPayload(session.userId);
    return NextResponse.json({ ...session.tokens, ...payload, deviceSessionId: session.deviceSessionId, sensitiveUntil: session.sensitiveUntil });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memverifikasi kode';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
