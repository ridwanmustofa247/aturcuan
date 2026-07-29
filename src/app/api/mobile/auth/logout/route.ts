import { NextRequest, NextResponse } from 'next/server';
import { revokeMobileSessionByRefreshToken } from '@/lib/mobile-auth';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken : '';
  if (refreshToken) await revokeMobileSessionByRefreshToken(refreshToken);
  return NextResponse.json({ ok: true });
}
