import { NextResponse } from 'next/server';
import { createPwaHandoffToken } from '@/lib/pwa-handoff';
import { requireSession } from '@/lib/api-auth';

export async function POST() {
  const access = await requireSession();
  if (!access.ok) return access.response;
  const { userId } = access.auth;

  return NextResponse.json({
    token: await createPwaHandoffToken(userId),
    expiresInSec: 2 * 60,
  });
}
