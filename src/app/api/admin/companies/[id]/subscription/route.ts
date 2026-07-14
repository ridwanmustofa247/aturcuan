import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSuperAdmin } from '@/lib/admin';
import { nextBillingPeriodEnd } from '@/lib/billing/midtrans';
import { buildTrialEndDate } from '@/lib/subscription/trial';
import type { SubscriptionStatus } from '@/lib/subscription/types';
import {
  entitlementSeedFromSubscription,
  syncOwnerEntitlementToOwnedWorkspaces,
} from '@/lib/subscription/service';

const VALID_PLANS = ['FREE', 'PRO', 'BUSINESS'] as const;
const VALID_STATUSES: SubscriptionStatus[] = [
  'ACTIVE',
  'TRIALING',
  'PAST_DUE',
  'CANCELED',
  'EXPIRED',
];

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireSuperAdmin();
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id: companyId } = await params;
    const body = await req.json();
    const plan = typeof body.plan === 'string' ? body.plan.toUpperCase() : '';
    const status =
      typeof body.status === 'string' ? (body.status.toUpperCase() as SubscriptionStatus) : 'ACTIVE';
    const resetTrialUsed = Boolean(body.resetTrialUsed);

    if (!VALID_PLANS.includes(plan as (typeof VALID_PLANS)[number])) {
      return NextResponse.json({ error: 'Plan tidak valid' }, { status: 400 });
    }

    if (!VALID_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Status tidak valid' }, { status: 400 });
    }

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      return NextResponse.json({ error: 'Company tidak ditemukan' }, { status: 404 });
    }

    let trialEndsAt: Date | null = null;
    if (status === 'TRIALING') {
      if (body.trialEndsAt === null) {
        trialEndsAt = buildTrialEndDate();
      } else if (typeof body.trialEndsAt === 'string' && body.trialEndsAt) {
        const parsed = new Date(body.trialEndsAt);
        if (Number.isNaN(parsed.getTime())) {
          return NextResponse.json({ error: 'Tanggal trial tidak valid' }, { status: 400 });
        }
        trialEndsAt = parsed;
      } else {
        trialEndsAt = buildTrialEndDate();
      }
    }

    const currentPeriodEnd =
      plan === 'FREE' || status === 'TRIALING' ? null : nextBillingPeriodEnd();

    const existing = await prisma.subscription.findUnique({ where: { companyId } });

    let trialUsedAt: Date | null | undefined;
    if (resetTrialUsed) {
      trialUsedAt = null;
    } else if (status === 'TRIALING' && !existing?.trialUsedAt) {
      trialUsedAt = new Date();
    }

    const subscription = await prisma.subscription.upsert({
      where: { companyId },
      create: {
        companyId,
        plan,
        status,
        currentPeriodEnd,
        trialEndsAt,
        trialUsedAt: status === 'TRIALING' ? (trialUsedAt ?? new Date()) : null,
        provider: 'manual',
      },
      update: {
        plan,
        status,
        currentPeriodEnd,
        trialEndsAt,
        ...(trialUsedAt !== undefined ? { trialUsedAt } : {}),
        provider: 'manual',
      },
    });

    if (plan === 'BUSINESS' || plan === 'PRO') {
      const owner = await prisma.member.findFirst({
        where: { companyId, role: 'OWNER' },
        select: { userId: true },
      });
      if (owner) {
        await syncOwnerEntitlementToOwnedWorkspaces(
          owner.userId,
          entitlementSeedFromSubscription(subscription),
          { billingCompanyId: companyId }
        );
        await prisma.subscription.update({
          where: { companyId },
          data: {
            plan,
            status,
            currentPeriodEnd,
            trialEndsAt,
            ...(trialUsedAt !== undefined ? { trialUsedAt } : {}),
            provider: 'manual',
          },
        });
      }
    }

    return NextResponse.json(subscription);
  } catch (error) {
    console.error('PUT /api/admin/companies/[id]/subscription', error);
    return NextResponse.json({ error: 'Gagal memperbarui subscription' }, { status: 500 });
  }
}
