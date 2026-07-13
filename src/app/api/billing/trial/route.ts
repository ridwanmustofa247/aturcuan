import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getCompanySubscription } from '@/lib/subscription/service';
import { buildTrialEndDate, canStartTrial } from '@/lib/subscription/trial';

export async function POST() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if ((session.user as any).role !== 'OWNER') {
      return NextResponse.json({ error: 'Hanya owner yang dapat memulai trial' }, { status: 403 });
    }

    const companyId = (session.user as any).companyId;
    const sub = await getCompanySubscription(companyId);

    if (!canStartTrial(sub)) {
      return NextResponse.json({ error: 'Trial Pro tidak tersedia untuk workspace ini' }, { status: 400 });
    }

    const trialEndsAt = buildTrialEndDate();
    const updated = await prisma.subscription.update({
      where: { companyId },
      data: {
        plan: 'PRO',
        status: 'TRIALING',
        trialEndsAt,
        trialUsedAt: new Date(),
      },
    });

    return NextResponse.json({
      message: 'Trial Pro 30 hari berhasil diaktifkan',
      subscription: updated,
      trialEndsAt,
    });
  } catch (error) {
    console.error('POST /api/billing/trial', error);
    return NextResponse.json({ error: 'Gagal memulai trial' }, { status: 500 });
  }
}
