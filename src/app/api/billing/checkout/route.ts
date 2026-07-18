import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  buildOrderId,
  createSnapTransaction,
  getMidtransClientKey,
  isMidtransConfigured,
  normalizeBillingInterval,
} from '@/lib/billing/midtrans';
import { PAID_PLANS, type SubscriptionPlan } from '@/lib/subscription/types';
import { requireCompanyAccess } from '@/lib/api-auth';

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const { companyId, session } = authResult.auth;

    if (!isMidtransConfigured()) {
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
    const snap = await createSnapTransaction({
      orderId,
      plan,
      interval,
      companyId,
      companyName: company.name,
      customerEmail: session.user?.email || '',
      customerName: session.user?.name || 'Customer',
    });

    return NextResponse.json({
      snapToken: snap.token,
      redirectUrl: snap.redirectUrl,
      clientKey: getMidtransClientKey(),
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
