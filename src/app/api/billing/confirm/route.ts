import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  isSuccessfulPayment,
  nextBillingPeriodEnd,
  normalizeBillingInterval,
  parseIntervalFromOrderId,
} from '@/lib/billing/midtrans';
import { PAID_PLANS, type SubscriptionPlan } from '@/lib/subscription/types';
import { activatePaidSubscription } from '@/lib/subscription/service';
import { requireCompanyAccess } from '@/lib/api-auth';

function getServerKey() {
  return process.env.MIDTRANS_SERVER_KEY || '';
}

function midtransStatusUrl(orderId: string) {
  const prod = process.env.MIDTRANS_IS_PRODUCTION === 'true';
  const host = prod ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
  return `${host}/v2/${encodeURIComponent(orderId)}/status`;
}

async function fetchMidtransStatus(orderId: string) {
  const serverKey = getServerKey();
  if (!serverKey) throw new Error('Midtrans belum dikonfigurasi');

  const auth = Buffer.from(`${serverKey}:`).toString('base64');
  const res = await fetch(midtransStatusUrl(orderId), {
    headers: {
      Accept: 'application/json',
      Authorization: `Basic ${auth}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, string>;
  if (!res.ok) {
    throw new Error(data.status_message || 'Gagal memverifikasi pembayaran Midtrans');
  }
  return data;
}

/**
 * Client-side Snap onSuccess often arrives before/without webhook.
 * Confirm activates the paid plan immediately after verifying Midtrans status.
 */
export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const body = await req.json();
    const orderId = typeof body.orderId === 'string' ? body.orderId : '';
    const plan = body.plan as SubscriptionPlan;
    const interval = body.interval
      ? normalizeBillingInterval(body.interval)
      : parseIntervalFromOrderId(orderId);

    if (!orderId || !PAID_PLANS.includes(plan as (typeof PAID_PLANS)[number])) {
      return NextResponse.json({ error: 'Data konfirmasi tidak valid' }, { status: 400 });
    }

    // Order id embeds company prefix: AC-{companyId.slice(0,8)}-{plan}-...
    const companyPrefix = companyId.slice(0, 8);
    if (!orderId.includes(companyPrefix) || !orderId.includes(plan)) {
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

    const status = await fetchMidtransStatus(orderId);
    if (!isSuccessfulPayment(status.transaction_status, status.fraud_status)) {
      return NextResponse.json(
        { error: 'Pembayaran belum berhasil', status: status.transaction_status },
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
