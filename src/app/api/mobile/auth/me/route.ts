import { NextResponse } from 'next/server';
import { requireSession } from '@/lib/api-auth';
import { mobileUserPayload } from '@/lib/mobile-auth';

export async function GET() {
  const authResult = await requireSession();
  if (!authResult.ok) return authResult.response;
  if (!authResult.auth.isMobile) {
    return NextResponse.json({ error: 'Endpoint ini khusus aplikasi mobile' }, { status: 400 });
  }
  const payload = await mobileUserPayload(authResult.auth.userId);
  return NextResponse.json(payload);
}
