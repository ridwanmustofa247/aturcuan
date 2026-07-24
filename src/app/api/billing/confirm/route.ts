import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  nextBillingPeriodEnd,
  normalizeBillingInterval,
  parseIntervalFromOrderId,
  parseOrderMetadata,
} from '@/lib/billing/common';
import {
  fetchDokuOrderStatus,
  isDokuConfigured,
  isSuccessfulDokuPayment,
} from '@/lib/billing/doku';
import { PAID_PLANS, type SubscriptionPlan } from '@/lib/subscription/types';
import { activatePaidSubscription } from '@/lib/subscription/service';
import { requireCompanyAccess } from '@/lib/api-auth';

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForSuccessfulPayment(orderId: string) {
  const attempts = 5;
  let lastStatus: string | undefined;

  for (let i = 0; i < attempts; i++) {
    // Webhook may win the race while we poll status.
    // Caller also checks DB before/after; keep status-focused here.
    const status = await fetchDokuOrderStatus(orderId);
    const txStatus = status.transaction?.status;
    lastStatus = txStatus || status.order?.status;

    if (isSuccessfulDokuPayment(txStatus)) {
      return { ok: true as const, status, lastStatus };
    }

    const upper = String(txStatus || '').toUpperCase();
    if (['FAILED', 'EXPIRED', 'REFUNDED'].includes(upper)) {
      return { ok: false as const, status, lastStatus };
    }

    if (i < attempts - 1) {
      await sleep(1500);
    }
  }

  return { ok: false as const, status: null, lastStatus };
}

/**
 * After DOKU redirects back to /billing, client confirms payment.
 * Activates plan immediately if Check Status reports SUCCESS (webhook may lag).
 */
export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    if (!isDokuConfigured()) {
      return NextResponse.json(
        { error: 'Pembayaran belum dikonfigurasi' },
        { status: 503 }
      );
    }

    const body = await req.json();
    const orderId = typeof body.orderId === 'string' ? body.orderId : '';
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

    if (meta.companyId && meta.companyId !== companyId) {
      return NextResponse.json({ error: 'Order tidak cocok dengan workspace' }, { status: 400 });
    }
    if (!orderId.includes(companyId) || !orderId.includes(plan)) {
      return NextResponse.json({ error: 'Order tidak cocok dengan workspace' }, { status: 400 });
    }

    const existing = await prisma.subscription.findUnique({ where: { companyId } });
    if (
      existing &&
      existing.providerSubId === orderId &&
      existing.status === 'ACTIVE' &&
      existing.plan === plan
    ) {
      return NextResponse.json({ ok: true, subscription: existing, duplicate: true });
    }

    const result = await waitForSuccessfulPayment(orderId);

    // Re-check DB in case webhook activated during polling.
    const afterPoll = await prisma.subscription.findUnique({ where: { companyId } });
    if (
      afterPoll &&
      afterPoll.providerSubId === orderId &&
      afterPoll.status === 'ACTIVE' &&
      afterPoll.plan === plan
    ) {
      return NextResponse.json({ ok: true, subscription: afterPoll, duplicate: true });
    }

    if (!result.ok) {
      const pending =
        !result.lastStatus ||
        ['PENDING', 'REDIRECT', 'ORDER_GENERATED'].includes(
          String(result.lastStatus).toUpperCase()
        );
      return NextResponse.json(
        {
          error: pending
            ? 'Pembayaran masih diproses. Tunggu sebentar lalu refresh halaman billing.'
            : `Pembayaran belum berhasil${result.lastStatus ? ` (status: ${result.lastStatus})` : ''}`,
          status: result.lastStatus,
        },
        { status: 402 }
      );
    }

    const subscription = await activatePaidSubscription({
      companyId,
      plan: plan as (typeof PAID_PLANS)[number],
      orderId,
      periodEnd: nextBillingPeriodEnd(new Date(), interval),
    });

    return NextResponse.json({
      ok: true,
      message: `Plan ${plan} berhasil diaktifkan`,
      subscription,
    });
  } catch (error) {
    console.error('POST /api/billing/confirm', error);
    const message = error instanceof Error ? error.message : 'Gagal mengonfirmasi pembayaran';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
