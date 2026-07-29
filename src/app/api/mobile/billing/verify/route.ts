import { NextRequest, NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { recordStoreEntitlement, verifyStorePurchase, type StoreSource } from '@/lib/billing/store';

export async function POST(req: NextRequest) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const body = await req.json().catch(() => ({}));
    const source: StoreSource | null =
      body.source === 'APPLE_APP_STORE' || body.source === 'GOOGLE_PLAY' ? body.source : null;
    if (!source) return NextResponse.json({ error: 'Store tidak valid' }, { status: 400 });

    const purchase = await verifyStorePurchase({
      source,
      transactionId: typeof body.transactionId === 'string' ? body.transactionId : undefined,
      purchaseToken: typeof body.purchaseToken === 'string' ? body.purchaseToken : undefined,
      packageName: typeof body.packageName === 'string' ? body.packageName : undefined,
      environment: typeof body.environment === 'string' ? body.environment : undefined,
    });
    const entitlement = await recordStoreEntitlement({
      ownerUserId: authResult.auth.userId,
      companyId: authResult.auth.companyId,
      purchase,
    });
    return NextResponse.json({ ok: true, entitlement, purchase: { plan: purchase.plan, status: purchase.status, expiresAt: purchase.expiresAt } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal memverifikasi pembelian';
    console.error('POST /api/mobile/billing/verify', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
