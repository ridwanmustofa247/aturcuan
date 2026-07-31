import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCompanySubscription } from '@/lib/subscription/service';
import { buildTrialEndDate, canStartTrial } from '@/lib/subscription/trial';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanySubscription } from '@/lib/cache/company-view-cache';

export async function POST() {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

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

    await invalidateCompanySubscription([companyId]);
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
