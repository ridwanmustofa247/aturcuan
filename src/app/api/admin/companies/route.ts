import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/admin';
import { resolveEffectivePlan } from '@/lib/subscription/trial';
import { PLAN_LABELS, normalizePlan } from '@/lib/subscription/plans';

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const companies = await prisma.company.findMany({
      include: {
        subscription: true,
        members: {
          include: {
            user: { select: { id: true, name: true, email: true } },
          },
        },
        _count: { select: { members: true, transactions: true, accounts: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const rows = companies.map((company) => {
      const owner = company.members.find((m) => m.role === 'OWNER')?.user ?? null;
      const sub = company.subscription;
      const plan = normalizePlan(sub?.plan);
      const effectivePlan = sub
        ? resolveEffectivePlan({
            id: sub.id,
            companyId: sub.companyId,
            plan: sub.plan,
            status: sub.status,
            currentPeriodEnd: sub.currentPeriodEnd,
            trialEndsAt: sub.trialEndsAt,
            trialUsedAt: sub.trialUsedAt,
            provider: sub.provider,
            providerSubId: sub.providerSubId,
          })
        : 'FREE';

      return {
        id: company.id,
        name: company.name,
        accountType: company.accountType,
        createdAt: company.createdAt,
        owner,
        memberCount: company._count.members,
        transactionCount: company._count.transactions,
        accountCount: company._count.accounts,
        subscription: sub
          ? {
              id: sub.id,
              plan: sub.plan,
              planLabel: PLAN_LABELS[plan],
              status: sub.status,
              effectivePlan,
              effectivePlanLabel: PLAN_LABELS[effectivePlan],
              currentPeriodEnd: sub.currentPeriodEnd,
              trialEndsAt: sub.trialEndsAt,
              trialUsedAt: sub.trialUsedAt,
              provider: sub.provider,
            }
          : {
              id: null,
              plan: 'FREE',
              planLabel: PLAN_LABELS.FREE,
              status: 'ACTIVE',
              effectivePlan: 'FREE' as const,
              effectivePlanLabel: PLAN_LABELS.FREE,
              currentPeriodEnd: null,
              trialEndsAt: null,
              trialUsedAt: null,
              provider: null,
            },
      };
    });

    return NextResponse.json(rows);
  } catch (error) {
    console.error('GET /api/admin/companies', error);
    return NextResponse.json({ error: 'Gagal memuat daftar perusahaan' }, { status: 500 });
  }
}
