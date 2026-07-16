import { NextResponse } from 'next/server';
import { findUserWithMembership } from '@/lib/bootstrap-company';
import { getCompanySubscription } from '@/lib/subscription/service';
import { PLAN_LABELS } from '@/lib/subscription/plans';
import { resolveEffectivePlan, getTrialDaysRemaining } from '@/lib/subscription/trial';
import { prisma } from '@/lib/prisma';
import { requireSession } from '@/lib/api-auth';

export async function POST(req: Request) {
  try {
    const authResult = await requireSession();
    if (!authResult.ok) return authResult.response;

    const dbUser = await findUserWithMembership(authResult.auth.email);
    if (!dbUser) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const companyId = typeof body.companyId === 'string' ? body.companyId : '';
    if (!companyId) {
      return NextResponse.json({ error: 'companyId wajib diisi' }, { status: 400 });
    }

    const membership = await prisma.member.findUnique({
      where: {
        userId_companyId: {
          userId: dbUser.id,
          companyId,
        },
      },
      include: { company: true },
    });

    if (!membership) {
      return NextResponse.json(
        { error: 'Anda tidak memiliki akses ke workspace ini' },
        { status: 403 }
      );
    }

    await prisma.user.update({
      where: { id: dbUser.id },
      data: { activeCompanyId: companyId },
    });

    const sub = await getCompanySubscription(companyId);
    const effectivePlan = resolveEffectivePlan(sub);

    // Client should call session.update({}) so JWT re-syncs from DB (activeCompanyId).
    return NextResponse.json({
      success: true,
      session: {
        companyId: membership.companyId,
        companyName: membership.company.name,
        companyLogo: membership.company.logo || null,
        accountType: membership.company.accountType,
        role: membership.role,
        plan: sub.plan,
        effectivePlan,
        planLabel: PLAN_LABELS[effectivePlan],
        subscriptionStatus: sub.status,
        trialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
        trialDaysRemaining: getTrialDaysRemaining(sub),
      },
    });
  } catch (error) {
    console.error('POST /api/workspaces/switch', error);
    return NextResponse.json({ error: 'Gagal beralih workspace' }, { status: 500 });
  }
}
