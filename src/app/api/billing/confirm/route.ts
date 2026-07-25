import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  nextBillingPeriodEnd,
  normalizeBillingInterval,
  parseIntervalFromOrderId,
  parseOrderMetadata,
} from '@/lib/billing/common';
import {
  fetchXenditPaymentSession,
  isCompletedXenditSession,
  isXenditConfigured,
} from '@/lib/billing/xendit';
import { PAID_PLANS, planPriceIdr, type SubscriptionPlan } from '@/lib/subscription/types';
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
 * Xendit normally activates the plan through its signed webhook. This endpoint
 * also verifies the returned Payment Session against Xendit to avoid a webhook race.
 */
export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    if (!isXenditConfigured()) {
      return NextResponse.json(
        { error: 'Pembayaran belum dikonfigurasi' },
        { status: 503 }
      );
    }

    const body = await req.json();
    const orderId = typeof body.orderId === 'string' ? body.orderId : '';
    const paymentSessionId =
      typeof body.paymentSessionId === 'string' ? body.paymentSessionId : '';
    const meta = parseOrderMetadata(orderId);
    const plan = (body.plan as SubscriptionPlan) || meta.plan;
    const interval = body.interval
      ? normalizeBillingInterval(body.interval)
      : meta.plan
        ? meta.interval
        : parseIntervalFromOrderId(orderId);

    if (!orderId || !plan || !PAID_PLANS.includes(plan as (typeof PAID_PLANS)[number])) {
      return NextResponse.json({ error: 'Data konfirmasi tidak valid' }, { status: 400 });
    }
    if (meta.companyId !== companyId || !orderId.includes(companyId) || !orderId.includes(plan)) {
      return NextResponse.json({ error: 'Order tidak cocok dengan workspace' }, { status: 400 });
    }

    const existing = await prisma.subscription.findUnique({ where: { companyId } });
    if (isActivatedSubscription(existing, orderId, plan)) {
      return NextResponse.json({
        ok: true,
        subscription: existing,
        duplicate: true,
        message: 'Paket Anda sudah aktif.',
      });
    }

    if (!paymentSessionId) {
      return NextResponse.json({
        ok: false,
        pending: true,
        message: 'Pembayaran sedang diverifikasi. Paket akan aktif otomatis setelah webhook Xendit diterima.',
      }, { status: 202 });
    }

    const paymentSession = await fetchXenditPaymentSession(paymentSessionId);
    if (paymentSession.reference_id !== orderId) {
      return NextResponse.json({ error: 'Sesi pembayaran tidak cocok dengan order' }, { status: 400 });
    }
    if (
      paymentSession.amount !== planPriceIdr(plan as (typeof PAID_PLANS)[number], interval) ||
      paymentSession.currency !== 'IDR'
    ) {
      return NextResponse.json({ error: 'Nominal pembayaran tidak cocok dengan paket' }, { status: 400 });
    }
    if (!isCompletedXenditSession(paymentSession)) {
      return NextResponse.json({
        ok: false,
        pending: true,
        message: 'Pembayaran masih diproses. Paket akan aktif otomatis setelah pembayaran berhasil.',
        status: paymentSession.status || 'ACTIVE',
      }, { status: 202 });
    }

    const subscription = await activatePaidSubscription({
      companyId,
      plan: plan as (typeof PAID_PLANS)[number],
      orderId,
      periodEnd: nextBillingPeriodEnd(new Date(), interval),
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
