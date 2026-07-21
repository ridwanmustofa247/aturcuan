import { NextResponse } from 'next/server';
import { requireMarketplacePreviewAccess } from '@/lib/marketplace/access';
import { revokeMarketplaceConnection } from '@/lib/marketplace/connections';

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireMarketplacePreviewAccess({
    write: true,
    roles: ['OWNER', 'ADMIN'],
  });
  if (!authResult.ok) return authResult.response;

  const removed = await revokeMarketplaceConnection(
    authResult.auth.companyId,
    (await params).id
  );
  if (!removed) return NextResponse.json({ error: 'Koneksi tidak ditemukan' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
