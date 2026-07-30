import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  verifyAppleNotification,
  verifyAppleTransactionJws,
} from '@/lib/billing/apple-verification';
import {
  markBillingWebhookProcessed,
  recordBillingWebhookEvent,
  recordStoreEntitlement,
  verifyStorePurchase,
} from '@/lib/billing/store';

function value(source: object, key: string) {
  const record = source as Record<string, unknown>;
  return typeof record[key] === 'string' ? String(record[key]) : '';
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as { signedPayload?: string };
    if (!body.signedPayload) return NextResponse.json({ error: 'Payload Apple tidak valid' }, { status: 400 });
    let payload;
    try {
      payload = await verifyAppleNotification(body.signedPayload);
    } catch {
      return NextResponse.json({ error: 'Tanda tangan webhook Apple tidak valid' }, { status: 401 });
    }
    const eventId = value(payload, 'notificationUUID');
    if (!eventId) return NextResponse.json({ error: 'Notification Apple tidak memiliki ID' }, { status: 400 });
    if (!(await recordBillingWebhookEvent('APPLE_APP_STORE', eventId, payload))) {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    const data = payload.data || {};
    const signed = value(data, 'signedTransactionInfo');
    if (!signed) {
      await markBillingWebhookProcessed('APPLE_APP_STORE', eventId);
      return NextResponse.json({ ok: true, ignored: true });
    }
    const transaction = await verifyAppleTransactionJws(signed);
    const originalId = value(transaction, 'originalTransactionId');
    const transactionId = value(transaction, 'transactionId');
    const existing = await prisma.billingEntitlement.findUnique({
      where: { externalId: `apple:${originalId}` },
      select: { ownerUserId: true, companyId: true },
    });
    // Initial attribution is made by the authenticated verify endpoint. A later
    // server event can then safely refresh the entitlement without trusting a device.
    if (!existing || !transactionId) {
      await markBillingWebhookProcessed('APPLE_APP_STORE', eventId);
      return NextResponse.json({ ok: true, unlinked: true });
    }
    const purchase = await verifyStorePurchase({
      source: 'APPLE_APP_STORE',
      transactionId,
      environment: value(transaction, 'environment') || undefined,
    });
    await recordStoreEntitlement({ ...existing, purchase });
    await markBillingWebhookProcessed('APPLE_APP_STORE', eventId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('POST /api/billing/apple/notifications', error);
    return NextResponse.json({ error: 'Webhook Apple gagal diproses' }, { status: 500 });
  }
}
