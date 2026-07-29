import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildOrderId, normalizeBillingInterval } from '@/lib/billing/common';
import { createXenditPaymentSession, isXenditConfigured } from '@/lib/billing/xendit';
import { PAID_PLANS, type SubscriptionPlan } from '@/lib/subscription/types';
import { requireCompanyAccess } from '@/lib/api-auth';
import { amountForInterval, getActivePlanPrice } from '@/lib/plan-pricing';
import { getPlanPresentations } from '@/lib/plan-presentation';

const CHECKOUT_LIFETIME_MS = 24 * 60 * 60 * 1000;

export async function POST(req: Request) {
  let createdOrderId: string | null = null;
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    if (!isXenditConfigured()) {
      return NextResponse.json(
        { error: 'Pembayaran belum dikonfigurasi. Hubungi admin.' },
        { status: 503 }
      );
    }

    const body = await req.json();
    const rawPlan = body.plan as SubscriptionPlan;
    if (!PAID_PLANS.includes(rawPlan as (typeof PAID_PLANS)[number])) {
      return NextResponse.json({ error: 'Plan tidak valid' }, { status: 400 });
    }
    const plan = rawPlan as (typeof PAID_PLANS)[number];
    const interval = normalizeBillingInterval(body.interval);
    const presentation = (await getPlanPresentations()).find(
      (item) => item.plan === plan
    );
    if (!presentation?.isVisible) {
      return NextResponse.json(
        { error: 'Plan ini sedang tidak tersedia untuk checkout' },
        { status: 400 }
      );
    }

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      return NextResponse.json({ error: 'Company tidak ditemukan' }, { status: 404 });
    }

    const priceVersion = await getActivePlanPrice(plan);
    const amount = amountForInterval(priceVersion, interval);
    const orderId = buildOrderId(companyId, plan, interval);
    createdOrderId = orderId;
    const expiresAt = new Date(Date.now() + CHECKOUT_LIFETIME_MS);

    await prisma.billingCheckoutSession.create({
      data: {
        orderId,
        companyId,
        plan,
        interval,
        amount,
        priceVersionId: priceVersion.id,
        expiresAt,
      },
    });

    const checkout = await createXenditPaymentSession({
      orderId,
      plan,
      interval,
      companyId,
      amount,
      priceVersionId: priceVersion.id,
    });
    await prisma.billingCheckoutSession.update({
      where: { orderId },
      data: { paymentSessionId: checkout.paymentSessionId },
    });

    return NextResponse.json({
      paymentUrl: checkout.paymentUrl,
      paymentSessionId: checkout.paymentSessionId,
      orderId,
      plan,
      interval,
      amount,
      expiresAt,
    });
  } catch (error) {
    if (createdOrderId) {
      await prisma.billingCheckoutSession
        .update({
          where: { orderId: createdOrderId },
          data: { status: 'FAILED' },
        })
        .catch(() => undefined);
    }
    console.error('POST /api/billing/checkout', error);
    const message = error instanceof Error ? error.message : 'Gagal membuat checkout';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
