import { NextRequest, NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { recordStoreEntitlement, verifyStorePurchase, type StoreSource } from '@/lib/billing/store';

type RestoreItem = {
  source?: StoreSource;
  transactionId?: string;
  purchaseToken?: string;
  packageName?: string;
  environment?: string;
};

export async function POST(req: NextRequest) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const body = await req.json().catch(() => ({}));
    const purchases = Array.isArray(body.purchases) ? (body.purchases as RestoreItem[]) : [];
    if (!purchases.length || purchases.length > 20) {
      return NextResponse.json({ error: 'Daftar pembelian untuk dipulihkan tidak valid' }, { status: 400 });
    }

    const restored = [];
    for (const item of purchases) {
      if (item.source !== 'APPLE_APP_STORE' && item.source !== 'GOOGLE_PLAY') continue;
      const purchase = await verifyStorePurchase(item as Required<Pick<RestoreItem, 'source'>> & RestoreItem);
      const entitlement = await recordStoreEntitlement({
        ownerUserId: authResult.auth.userId,
        companyId: authResult.auth.companyId,
        purchase,
      });
      restored.push({ id: entitlement.id, plan: purchase.plan, status: purchase.status });
    }
    return NextResponse.json({ ok: true, restored });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memulihkan pembelian';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
