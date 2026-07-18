import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  isSuccessfulPayment,
  nextBillingPeriodEnd,
  normalizeBillingInterval,
  parseIntervalFromOrderId,
  verifyMidtransSignature,
} from '@/lib/billing/midtrans';
import { PAID_PLANS, type SubscriptionPlan } from '@/lib/subscription/types';
import { activatePaidSubscription } from '@/lib/subscription/service';

export async function GET() {
  return NextResponse.json({ ok: true, message: 'Webhook endpoint ready' });
}

/**
 * Midtrans dashboard "Test notification" expects HTTP 2xx.
 * Real payments still require a valid signature + our checkout metadata.
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, string>;

    if (!verifyMidtransSignature(body)) {
      // Invalid signature: reject. If Midtrans Test fails with this,
      // production MIDTRANS_SERVER_KEY likely mismatches the dashboard mode.
      console.warn('[billing/webhook] invalid signature', {
        orderId: body.order_id,
        hasServerKey: Boolean(process.env.MIDTRANS_SERVER_KEY),
        isProduction: process.env.MIDTRANS_IS_PRODUCTION,
      });
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
    }

    const companyId = body.custom_field1;
    const plan = body.custom_field2 as SubscriptionPlan;
    const interval = body.custom_field3
      ? normalizeBillingInterval(body.custom_field3)
      : parseIntervalFromOrderId(body.order_id || '');
    const transactionStatus = body.transaction_status;
    const fraudStatus = body.fraud_status;
    const orderId = body.order_id;

    // Dashboard test payloads usually lack our Snap custom fields — acknowledge only.
    if (!companyId || !PAID_PLANS.includes(plan as (typeof PAID_PLANS)[number])) {
      return NextResponse.json({
        ok: true,
        acknowledged: true,
        message: 'Notification received (no subscription metadata to activate)',
      });
    }

    if (!isSuccessfulPayment(transactionStatus, fraudStatus)) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const existing = await prisma.subscription.findUnique({ where: { companyId } });
    if (existing?.providerSubId === orderId && existing.status === 'ACTIVE') {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    await activatePaidSubscription({
      companyId,
      plan: plan as (typeof PAID_PLANS)[number],
      orderId,
      periodEnd: nextBillingPeriodEnd(new Date(), interval),
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('POST /api/billing/webhook', error);
    // Still prefer 200 for Midtrans retries on parse errors of test bodies? Keep 500 for real failures.
    return NextResponse.json({ error: 'Webhook error' }, { status: 500 });
  }
}
