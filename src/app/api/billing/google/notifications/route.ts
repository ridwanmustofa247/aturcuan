import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  markBillingWebhookProcessed,
  recordBillingWebhookEvent,
  recordStoreEntitlement,
  verifyStorePurchase,
} from '@/lib/billing/store';
import { verifyGooglePubSubRequest } from '@/lib/billing/google-pubsub-auth';

export async function POST(req: NextRequest) {
  try {
    try {
      await verifyGooglePubSubRequest(req);
    } catch {
      return NextResponse.json({ error: 'Autentikasi Google Pub/Sub tidak valid' }, { status: 401 });
    }
    const body = await req.json() as { message?: { messageId?: string; data?: string } };
    const messageId = body.message?.messageId;
    const data = body.message?.data;
    if (!messageId || !data) return NextResponse.json({ error: 'Pesan Google tidak valid' }, { status: 400 });
    const decoded = JSON.parse(Buffer.from(data, 'base64').toString('utf8')) as {
      packageName?: string;
      subscriptionNotification?: { purchaseToken?: string };
    };
    const expectedPackage = process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim();
    if (!expectedPackage || decoded.packageName !== expectedPackage) {
      return NextResponse.json({ error: 'Package Google Play tidak valid' }, { status: 400 });
    }
    if (!(await recordBillingWebhookEvent('GOOGLE_PLAY', messageId, decoded))) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    const purchaseToken = decoded.subscriptionNotification?.purchaseToken;
    if (!purchaseToken || !decoded.packageName) {
      await markBillingWebhookProcessed('GOOGLE_PLAY', messageId);
      return NextResponse.json({ ok: true, ignored: true });
    }
    const existing = await prisma.billingEntitlement.findUnique({
      where: { externalId: `google:${purchaseToken}` },
      select: { ownerUserId: true, companyId: true },
    });
    if (!existing) {
      await markBillingWebhookProcessed('GOOGLE_PLAY', messageId);
      return NextResponse.json({ ok: true, unlinked: true });
    }
    const purchase = await verifyStorePurchase({
      source: 'GOOGLE_PLAY',
      purchaseToken,
      packageName: decoded.packageName,
    });
    await recordStoreEntitlement({ ...existing, purchase });
    await markBillingWebhookProcessed('GOOGLE_PLAY', messageId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('POST /api/billing/google/notifications', error);
    return NextResponse.json({ error: 'Webhook Google gagal diproses' }, { status: 500 });
  }
}
