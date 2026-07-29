import { NextRequest, NextResponse } from 'next/server';
import { decodeJwt } from 'jose';
import { prisma } from '@/lib/prisma';
import {
  markBillingWebhookProcessed,
  recordBillingWebhookEvent,
  recordStoreEntitlement,
  verifyStorePurchase,
} from '@/lib/billing/store';

function value(source: Record<string, unknown>, key: string) {
  return typeof source[key] === 'string' ? String(source[key]) : '';
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as { signedPayload?: string };
    if (!body.signedPayload) return NextResponse.json({ error: 'Payload Apple tidak valid' }, { status: 400 });
    const payload = decodeJwt(body.signedPayload) as Record<string, unknown>;
    const eventId = value(payload, 'notificationUUID');
    if (!eventId) return NextResponse.json({ error: 'Notification Apple tidak memiliki ID' }, { status: 400 });
    if (!(await recordBillingWebhookEvent('APPLE_APP_STORE', eventId, payload))) {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    const data = (payload.data || {}) as Record<string, unknown>;
    const signed = value(data, 'signedTransactionInfo');
    if (!signed) {
      await markBillingWebhookProcessed('APPLE_APP_STORE', eventId);
      return NextResponse.json({ ok: true, ignored: true });
    }
    const transaction = decodeJwt(signed) as Record<string, unknown>;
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
