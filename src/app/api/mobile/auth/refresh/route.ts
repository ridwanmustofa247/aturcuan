import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { mobileUserPayload, refreshMobileSession } from '@/lib/mobile-auth';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken : '';
  const [sessionId] = refreshToken.split('.');
  const tokens = await refreshMobileSession(refreshToken);
  if (!tokens || !sessionId) {
    return NextResponse.json({ error: 'Sesi telah berakhir. Silakan masuk lagi.' }, { status: 401 });
  }
  const session = await prisma.mobileAuthSession.findUnique({ where: { id: sessionId }, select: { userId: true, deviceSessionId: true } });
  if (!session) return NextResponse.json({ error: 'Sesi tidak ditemukan' }, { status: 401 });
  const payload = await mobileUserPayload(session.userId);
  return NextResponse.json({ ...tokens, ...payload, deviceSessionId: session.deviceSessionId });
}
