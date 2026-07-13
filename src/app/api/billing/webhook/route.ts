import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  isSuccessfulPayment,
  nextBillingPeriodEnd,
  verifyMidtransSignature,
} from '@/lib/billing/midtrans';
import type { SubscriptionPlan } from '@/lib/subscription/types';

export async function GET() {
  return NextResponse.json({ ok: true, message: 'Webhook endpoint ready' });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Record<string, string>;
    if (!verifyMidtransSignature(body)) {
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
    }

    const companyId = body.custom_field1;
    const plan = body.custom_field2 as SubscriptionPlan;
    const transactionStatus = body.transaction_status;
    const fraudStatus = body.fraud_status;
    const orderId = body.order_id;

    if (!companyId || (plan !== 'PRO' && plan !== 'BUSINESS')) {
      return NextResponse.json({ error: 'Invalid metadata' }, { status: 400 });
    }

    if (!isSuccessfulPayment(transactionStatus, fraudStatus)) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const existing = await prisma.subscription.findUnique({ where: { companyId } });
    if (existing?.providerSubId === orderId && existing.status === 'ACTIVE') {
      return NextResponse.json({ ok: true, duplicate: true });
    }

    await prisma.subscription.upsert({
      where: { companyId },
      create: {
        companyId,
        plan,
        status: 'ACTIVE',
        currentPeriodEnd: nextBillingPeriodEnd(),
        provider: 'midtrans',
        providerSubId: orderId,
      },
      update: {
        plan,
        status: 'ACTIVE',
        currentPeriodEnd: nextBillingPeriodEnd(),
        provider: 'midtrans',
        providerSubId: orderId,
        trialEndsAt: null,
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('POST /api/billing/webhook', error);
    return NextResponse.json({ error: 'Webhook error' }, { status: 500 });
  }
}
