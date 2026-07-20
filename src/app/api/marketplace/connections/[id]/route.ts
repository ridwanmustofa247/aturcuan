import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { revokeMarketplaceConnection } from '@/lib/marketplace/connections';

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireCompanyAccess({
    feature: 'marketplace',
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
