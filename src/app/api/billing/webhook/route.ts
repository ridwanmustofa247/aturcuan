import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { nextBillingPeriodEnd } from '@/lib/billing/common';
import {
  isSuccessfulMidtransPayment,
  isTerminalMidtransFailure,
  midtransAmountMatches,
  verifyMidtransSignature,
} from '@/lib/billing/midtrans';
import { PAID_PLANS } from '@/lib/subscription/types';
import { activatePaidSubscription } from '@/lib/subscription/service';

export async function GET() {
  return NextResponse.json({ ok: true, provider: 'midtrans', message: 'Webhook endpoint ready' });
}

/** Only a signature-verified, amount-matched Midtrans payment may activate a plan. */
export async function POST(req: Request) {
  try {
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    if (!verifyMidtransSignature(body)) {
      console.warn('[billing/webhook] invalid Midtrans signature', {
        orderId: body.order_id,
        hasServerKey: Boolean(process.env.MIDTRANS_SERVER_KEY),
        isProduction: process.env.MIDTRANS_IS_PRODUCTION,
      });
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
    }

    const orderId = typeof body.order_id === 'string' ? body.order_id : '';
    if (!orderId) {
      return NextResponse.json({
        ok: true,
        acknowledged: true,
        message: 'Notification received without an order ID',
      });
    }

    const snapshot = await prisma.billingCheckoutSession.findUnique({ where: { orderId } });
    // Midtrans dashboard test notifications do not reference a real checkout.
    if (!snapshot) {
      return NextResponse.json({
        ok: true,
        acknowledged: true,
        message: 'Notification received without a checkout snapshot',
      });
    }

    const plan = snapshot.plan as (typeof PAID_PLANS)[number];
    const interval = snapshot.interval === 'yearly' ? 'yearly' : 'monthly';
    if (!PAID_PLANS.includes(plan) || !['monthly', 'yearly'].includes(snapshot.interval)) {
      return NextResponse.json({ error: 'Invalid checkout snapshot' }, { status: 400 });
    }
    if (snapshot.status === 'PAID') {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    const transactionStatus =
      typeof body.transaction_status === 'string' ? body.transaction_status : undefined;
    const fraudStatus = typeof body.fraud_status === 'string' ? body.fraud_status : undefined;
    const statusCode = typeof body.status_code === 'string' ? body.status_code : undefined;
    const transactionId =
      typeof body.transaction_id === 'string' ? body.transaction_id : undefined;

    if (!isSuccessfulMidtransPayment(transactionStatus, fraudStatus, statusCode)) {
      if (isTerminalMidtransFailure(transactionStatus)) {
        const terminalStatus = String(transactionStatus).toLowerCase();
        await prisma.billingCheckoutSession.update({
          where: { orderId },
          data: { status: terminalStatus === 'expire' ? 'EXPIRED' : 'FAILED' },
        });
      }
      return NextResponse.json({
        ok: true,
        skipped: true,
        status: transactionStatus,
        fraudStatus,
      });
    }

    const grossAmount = typeof body.gross_amount === 'string' ? body.gross_amount : undefined;
    const currency = typeof body.currency === 'string' ? body.currency : undefined;
    if (!midtransAmountMatches(grossAmount, snapshot.amount) || currency !== snapshot.currency) {
      console.warn('[billing/webhook] Midtrans amount mismatch', {
        orderId,
        grossAmount,
        currency,
      });
      return NextResponse.json({ error: 'Payment amount mismatch' }, { status: 400 });
    }
    if (
      snapshot.paymentSessionId &&
      transactionId &&
      snapshot.paymentSessionId !== transactionId
    ) {
      return NextResponse.json({ error: 'Transaction mismatch' }, { status: 400 });
    }
    const company = await prisma.company.findUnique({ where: { id: snapshot.companyId } });
    if (!company) {
      return NextResponse.json({ ok: true, acknowledged: true, message: 'Company not found' });
    }

    const existing = await prisma.subscription.findUnique({
      where: { companyId: snapshot.companyId },
    });
    if (existing?.providerSubId === orderId && existing.status === 'ACTIVE') {
      await prisma.billingCheckoutSession.update({
        where: { orderId },
        data: {
          status: 'PAID',
          paidAt: snapshot.paidAt || new Date(),
          paymentSessionId: transactionId || snapshot.paymentSessionId,
        },
      });
      return NextResponse.json({ ok: true, duplicate: true });
    }

    await activatePaidSubscription({
      companyId: snapshot.companyId,
      plan,
      orderId,
      periodEnd: nextBillingPeriodEnd(new Date(), interval),
    });
    await prisma.billingCheckoutSession.update({
      where: { orderId },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        paymentSessionId: transactionId || snapshot.paymentSessionId,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('POST /api/billing/webhook', error);
    return NextResponse.json({ error: 'Webhook error' }, { status: 500 });
  }
}
