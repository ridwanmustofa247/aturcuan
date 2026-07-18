import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createPwaHandoffToken } from '@/lib/pwa-handoff';

export async function POST() {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!session?.user || !userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const twoFactorEnabled = Boolean((session.user as { twoFactorEnabled?: boolean }).twoFactorEnabled);
  const twoFactorVerified = (session.user as { twoFactorVerified?: boolean }).twoFactorVerified;
  if (twoFactorEnabled && twoFactorVerified === false) {
    return NextResponse.json({ error: '2FA belum diverifikasi' }, { status: 403 });
  }

  return NextResponse.json({
    token: createPwaHandoffToken(userId),
    expiresInSec: 15 * 60,
  });
}
