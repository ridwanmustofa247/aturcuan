import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  nextBillingPeriodEnd,
} from '@/lib/billing/common';
import {
  isCompletedXenditWebhook,
  verifyXenditWebhookToken,
  type XenditPaymentSessionWebhook,
} from '@/lib/billing/xendit';
import { PAID_PLANS } from '@/lib/subscription/types';
import { activatePaidSubscription } from '@/lib/subscription/service';

export async function GET() {
  return NextResponse.json({ ok: true, provider: 'xendit', message: 'Webhook endpoint ready' });
}

/** Xendit Payment Session webhook. Only a completed, token-verified session may activate a plan. */
export async function POST(req: Request) {
  try {
    let body: XenditPaymentSessionWebhook = {};
    try {
      body = (await req.json()) as XenditPaymentSessionWebhook;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    if (!verifyXenditWebhookToken(req.headers)) {
      console.warn('[billing/webhook] invalid Xendit callback token', {
        event: body.event,
        referenceId: body.data?.reference_id,
        hasWebhookToken: Boolean(process.env.XENDIT_WEBHOOK_TOKEN),
      });
      return NextResponse.json({ error: 'Invalid callback token' }, { status: 403 });
    }

    const orderId = body.data?.reference_id || '';
    if (!orderId) {
      return NextResponse.json({
        ok: true,
        acknowledged: true,
        message: 'Webhook received without subscription metadata',
      });
    }
    if (!isCompletedXenditWebhook(body)) {
      return NextResponse.json({ ok: true, skipped: true, event: body.event, status: body.data?.status });
    }

    const snapshot = await prisma.billingCheckoutSession.findUnique({ where: { orderId } });
    if (!snapshot) {
      return NextResponse.json({ error: 'Checkout snapshot not found' }, { status: 400 });
    }
    const companyId = snapshot.companyId;
    const plan = snapshot.plan as (typeof PAID_PLANS)[number];
    const interval = snapshot.interval === 'yearly' ? 'yearly' : 'monthly';
    if (!PAID_PLANS.includes(plan) || !['monthly', 'yearly'].includes(snapshot.interval)) {
      return NextResponse.json({ error: 'Invalid checkout snapshot' }, { status: 400 });
    }
    if (snapshot.status === 'PAID') {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    if (snapshot.expiresAt < new Date()) {
      await prisma.billingCheckoutSession.update({
        where: { orderId },
        data: { status: 'EXPIRED' },
      });
      return NextResponse.json({ error: 'Checkout snapshot expired' }, { status: 410 });
    }
    if (
      snapshot.paymentSessionId &&
      body.data?.payment_session_id &&
      snapshot.paymentSessionId !== body.data.payment_session_id
    ) {
      return NextResponse.json({ error: 'Payment session mismatch' }, { status: 400 });
    }
    if (
      body.data?.amount !== snapshot.amount ||
      body.data?.currency !== snapshot.currency
    ) {
      console.warn('[billing/webhook] Xendit amount mismatch', {
        referenceId: orderId,
        amount: body.data?.amount,
        currency: body.data?.currency,
      });
      return NextResponse.json({ error: 'Payment amount mismatch' }, { status: 400 });
    }

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      return NextResponse.json({ ok: true, acknowledged: true, message: 'Company not found' });
    }

    const existing = await prisma.subscription.findUnique({ where: { companyId } });
    if (existing?.providerSubId === orderId && existing.status === 'ACTIVE') {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    await activatePaidSubscription({
      companyId,
      plan,
      orderId,
      periodEnd: nextBillingPeriodEnd(new Date(), interval),
    });
    await prisma.billingCheckoutSession.update({
      where: { orderId },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        paymentSessionId: body.data?.payment_session_id || snapshot.paymentSessionId,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('POST /api/billing/webhook', error);
    return NextResponse.json({ error: 'Webhook error' }, { status: 500 });
  }
}
