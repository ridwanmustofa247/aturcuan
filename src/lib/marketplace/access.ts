import 'server-only';
import { NextResponse } from 'next/server';
import { requireCompanyAccess, type MemberRole } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';

export async function requireMarketplacePreviewAccess(
  options: { write?: boolean; roles?: MemberRole[] } = {}
) {
  const access = await requireCompanyAccess(options);
  if (!access.ok) return access;

  const user = await prisma.user.findUnique({
    where: { id: access.auth.userId },
    select: { isSuperAdmin: true },
  });
  if (!user?.isSuperAdmin) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: 'Marketplace segera hadir dan saat ini masih dalam uji coba terbatas.',
          code: 'MARKETPLACE_COMING_SOON',
        },
        { status: 403 }
      ),
    };
  }
  return access;
}
