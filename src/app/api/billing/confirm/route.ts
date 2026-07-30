import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  nextBillingPeriodEnd,
} from '@/lib/billing/common';
import {
  fetchMidtransTransactionStatus,
  isMidtransConfigured,
  isSuccessfulMidtransPayment,
  midtransAmountMatches,
} from '@/lib/billing/midtrans';
import { PAID_PLANS } from '@/lib/subscription/types';
import { activatePaidSubscription } from '@/lib/subscription/service';
import { requireCompanyAccess } from '@/lib/api-auth';

function isActivatedSubscription(
  subscription: { providerSubId: string | null; status: string; plan: string } | null,
  orderId: string,
  plan: string
) {
  return Boolean(
    subscription &&
      subscription.providerSubId === orderId &&
      subscription.status === 'ACTIVE' &&
      subscription.plan === plan
  );
}

/**
 * Midtrans normally activates the plan through its signed webhook. The hosted checkout
 * redirect can arrive first, so this endpoint independently verifies the order with Midtrans.
 */
export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    if (!isMidtransConfigured()) {
      return NextResponse.json(
        { error: 'Pembayaran belum dikonfigurasi' },
        { status: 503 }
      );
    }

    const body = await req.json();
    const orderId = typeof body.orderId === 'string' ? body.orderId : '';
    if (!orderId) {
      return NextResponse.json({ error: 'Data konfirmasi tidak valid' }, { status: 400 });
    }
    const snapshot = await prisma.billingCheckoutSession.findUnique({ where: { orderId } });
    if (!snapshot || snapshot.companyId !== companyId) {
      return NextResponse.json({ error: 'Order tidak cocok dengan workspace' }, { status: 400 });
    }
    const plan = snapshot.plan as (typeof PAID_PLANS)[number];
    if (!PAID_PLANS.includes(plan) || !['monthly', 'yearly'].includes(snapshot.interval)) {
      return NextResponse.json({ error: 'Snapshot checkout tidak valid' }, { status: 400 });
    }
    const interval = snapshot.interval === 'yearly' ? 'yearly' : 'monthly';

    const existing = await prisma.subscription.findUnique({ where: { companyId } });
    if (isActivatedSubscription(existing, orderId, plan)) {
      return NextResponse.json({
        ok: true,
        subscription: existing,
        duplicate: true,
        message: 'Paket Anda sudah aktif.',
      });
    }

    const transaction = await fetchMidtransTransactionStatus(orderId);
    if (transaction.order_id !== orderId) {
      return NextResponse.json({ error: 'Transaksi Midtrans tidak cocok dengan order' }, { status: 400 });
    }
    if (
      !midtransAmountMatches(transaction.gross_amount, snapshot.amount) ||
      transaction.currency !== snapshot.currency
    ) {
      return NextResponse.json({ error: 'Nominal pembayaran tidak cocok dengan paket' }, { status: 400 });
    }
    if (
      snapshot.paymentSessionId &&
      transaction.transaction_id &&
      snapshot.paymentSessionId !== transaction.transaction_id
    ) {
      return NextResponse.json({ error: 'Transaksi tidak cocok dengan snapshot checkout' }, { status: 400 });
    }
    if (
      !isSuccessfulMidtransPayment(
        transaction.transaction_status,
        transaction.fraud_status,
        transaction.status_code
      )
    ) {
      if (snapshot.expiresAt < new Date()) {
        await prisma.billingCheckoutSession.update({
          where: { orderId },
          data: { status: 'EXPIRED' },
        });
        return NextResponse.json({ error: 'Checkout sudah kedaluwarsa' }, { status: 410 });
      }
      return NextResponse.json({
        ok: false,
        pending: true,
        message: 'Pembayaran masih diproses. Paket akan aktif otomatis setelah notifikasi Midtrans diterima.',
        status: transaction.transaction_status || 'pending',
      }, { status: 202 });
    }

    const subscription = await activatePaidSubscription({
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
        paymentSessionId: transaction.transaction_id || snapshot.paymentSessionId,
      },
    });

    return NextResponse.json({
      ok: true,
      message: `Pembayaran berhasil. Paket ${plan} sudah aktif.`,
      subscription,
    });
  } catch (error) {
    console.error('POST /api/billing/confirm', error);
    const message = error instanceof Error ? error.message : 'Gagal mengonfirmasi pembayaran';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
