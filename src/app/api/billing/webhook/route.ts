import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  nextBillingPeriodEnd,
  normalizeBillingInterval,
  parseIntervalFromOrderId,
  parseOrderMetadata,
} from '@/lib/billing/common';
import {
  extractInvoiceFromNotification,
  isSuccessfulDokuPayment,
  verifyDokuNotificationSignature,
  type DokuNotificationBody,
} from '@/lib/billing/doku';
import { PAID_PLANS } from '@/lib/subscription/types';
import { activatePaidSubscription } from '@/lib/subscription/service';

export async function GET() {
  return NextResponse.json({ ok: true, message: 'Webhook endpoint ready' });
}

/**
 * DOKU HTTP notification after successful Checkout payment.
 * Verify Signature header, then activate subscription from invoice_number metadata.
 */
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    let body: DokuNotificationBody = {};
    try {
      body = rawBody ? (JSON.parse(rawBody) as DokuNotificationBody) : {};
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    if (
      !verifyDokuNotificationSignature({
        headers: req.headers,
        rawBody,
        requestTarget: '/api/billing/webhook',
      })
    ) {
      console.warn('[billing/webhook] invalid DOKU signature', {
        invoice: extractInvoiceFromNotification(body),
        hasSecret: Boolean(process.env.DOKU_SECRET_KEY),
        isProduction: process.env.DOKU_IS_PRODUCTION,
      });
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
    }

    const orderId = extractInvoiceFromNotification(body);
    const transactionStatus = body.transaction?.status;
    const meta = parseOrderMetadata(orderId);
    const companyId = meta.companyId;
    const plan = meta.plan;
    const interval = meta.plan
      ? meta.interval
      : orderId
        ? parseIntervalFromOrderId(orderId)
        : normalizeBillingInterval(undefined);

    if (!companyId || !plan || !PAID_PLANS.includes(plan)) {
      return NextResponse.json({
        ok: true,
        acknowledged: true,
        message: 'Notification received (no subscription metadata to activate)',
      });
    }

    if (!isSuccessfulDokuPayment(transactionStatus)) {
      // Checkout can send intermediate updates; ignore non-SUCCESS.
      return NextResponse.json({ ok: true, skipped: true, status: transactionStatus });
    }

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      return NextResponse.json({
        ok: true,
        acknowledged: true,
        message: 'Company not found for invoice',
      });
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
