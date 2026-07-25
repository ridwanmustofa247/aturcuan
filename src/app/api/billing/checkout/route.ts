import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildOrderId, normalizeBillingInterval } from '@/lib/billing/common';
import { createXenditPaymentSession, isXenditConfigured } from '@/lib/billing/xendit';
import { PAID_PLANS, type SubscriptionPlan } from '@/lib/subscription/types';
import { requireCompanyAccess } from '@/lib/api-auth';

export async function POST(req: Request) {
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

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      return NextResponse.json({ error: 'Company tidak ditemukan' }, { status: 404 });
    }

    const orderId = buildOrderId(companyId, plan, interval);
    const checkout = await createXenditPaymentSession({
      orderId,
      plan,
      interval,
      companyId,
    });

    return NextResponse.json({
      paymentUrl: checkout.paymentUrl,
      paymentSessionId: checkout.paymentSessionId,
      orderId,
      plan,
      interval,
    });
  } catch (error) {
    console.error('POST /api/billing/checkout', error);
    const message = error instanceof Error ? error.message : 'Gagal membuat checkout';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
