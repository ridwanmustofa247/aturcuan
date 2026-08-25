import { NextResponse } from 'next/server';
import { canAccessMarketplacePlatform, requireMarketplaceAccess, shopeeComingSoonResponse } from '@/lib/marketplace/access';
import { revokeMarketplaceConnection } from '@/lib/marketplace/connections';
import { prisma } from '@/lib/prisma';

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireMarketplaceAccess({
    write: true,
    roles: ['OWNER', 'ADMIN'],
  });
  if (!authResult.ok) return authResult.response;

  const id = (await params).id;
  const connection = await prisma.marketplaceConnection.findFirst({
    where: {
      id,
      companyId: authResult.auth.companyId,
    },
    select: { platform: true },
  });
  if (!connection) {
    return NextResponse.json({ error: 'Koneksi tidak ditemukan' }, { status: 404 });
  }
  if (!canAccessMarketplacePlatform(authResult.auth, connection.platform)) {
    return shopeeComingSoonResponse();
  }

  const removed = await revokeMarketplaceConnection(authResult.auth.companyId, id);
  if (!removed) return NextResponse.json({ error: 'Koneksi tidak ditemukan' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
