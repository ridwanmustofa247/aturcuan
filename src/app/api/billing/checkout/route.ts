import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  buildOrderId,
  createSnapTransaction,
  getMidtransClientKey,
  isMidtransConfigured,
} from '@/lib/billing/midtrans';
import type { SubscriptionPlan } from '@/lib/subscription/types';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if ((session.user as any).role !== 'OWNER') {
      return NextResponse.json({ error: 'Hanya owner yang dapat melakukan upgrade' }, { status: 403 });
    }

    if (!isMidtransConfigured()) {
      return NextResponse.json(
        { error: 'Pembayaran belum dikonfigurasi. Hubungi admin.' },
        { status: 503 }
      );
    }

    const body = await req.json();
    const plan = body.plan as SubscriptionPlan;
    if (plan !== 'PRO' && plan !== 'BUSINESS') {
      return NextResponse.json({ error: 'Plan tidak valid' }, { status: 400 });
    }

    const companyId = (session.user as any).companyId;
    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      return NextResponse.json({ error: 'Company tidak ditemukan' }, { status: 404 });
    }

    const orderId = buildOrderId(companyId, plan);
    const snap = await createSnapTransaction({
      orderId,
      plan,
      companyId,
      companyName: company.name,
      customerEmail: session.user.email || '',
      customerName: session.user.name || 'Customer',
    });

    return NextResponse.json({
      snapToken: snap.token,
      redirectUrl: snap.redirectUrl,
      clientKey: getMidtransClientKey(),
      orderId,
      plan,
    });
  } catch (error) {
    console.error('POST /api/billing/checkout', error);
    const message = error instanceof Error ? error.message : 'Gagal membuat checkout';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
