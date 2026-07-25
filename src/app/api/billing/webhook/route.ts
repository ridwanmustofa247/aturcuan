import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  nextBillingPeriodEnd,
  parseIntervalFromOrderId,
  parseOrderMetadata,
} from '@/lib/billing/common';
import {
  isCompletedXenditWebhook,
  verifyXenditWebhookToken,
  type XenditPaymentSessionWebhook,
} from '@/lib/billing/xendit';
import { PAID_PLANS, planPriceIdr } from '@/lib/subscription/types';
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
    const meta = parseOrderMetadata(orderId);
    const companyId = meta.companyId;
    const plan = meta.plan;
    const interval = meta.plan ? meta.interval : parseIntervalFromOrderId(orderId);

    if (!companyId || !plan || !PAID_PLANS.includes(plan)) {
      return NextResponse.json({
        ok: true,
        acknowledged: true,
        message: 'Webhook received without subscription metadata',
      });
    }
    if (!isCompletedXenditWebhook(body)) {
      return NextResponse.json({ ok: true, skipped: true, event: body.event, status: body.data?.status });
    }
    if (
      body.data?.amount !== planPriceIdr(plan as (typeof PAID_PLANS)[number], interval) ||
      body.data?.currency !== 'IDR'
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
      plan: plan as (typeof PAID_PLANS)[number],
      orderId,
      periodEnd: nextBillingPeriodEnd(new Date(), interval),
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('POST /api/billing/webhook', error);
    return NextResponse.json({ error: 'Webhook error' }, { status: 500 });
  }
}
