import { startOfMonth, endOfMonth } from 'date-fns';
import { prisma } from '@/lib/prisma';
import { nextBillingPeriodEnd, nextPaidSubscriptionPeriodEnd } from '@/lib/billing/common';
import type { BillingInterval, SubscriptionPlan, SubscriptionRecord } from './types';
import { resolveEffectivePlan } from './trial';
import { normalizePlan } from './plans';
import { invalidateCompanySubscription } from '@/lib/cache/company-view-cache';

const PLAN_RANK: Record<SubscriptionPlan, number> = {
  FREE: 0,
  BASIC: 1,
  PRO: 2,
  BUSINESS: 3,
};

export async function getCompanySubscription(companyId: string): Promise<SubscriptionRecord> {
  let sub = await prisma.subscription.findUnique({ where: { companyId } });
  if (!sub) {
    sub = await prisma.subscription.create({
      data: { companyId, plan: 'FREE', status: 'ACTIVE' },
    });
  }
  return sub;
}

export async function getEffectivePlanForCompany(companyId: string): Promise<SubscriptionPlan> {
  const sub = await getCompanySubscription(companyId);
  return resolveEffectivePlan(sub);
}

export async function countMonthlyTransactions(companyId: string): Promise<number> {
  const now = new Date();
  return prisma.transaction.count({
    where: {
      companyId,
      date: { gte: startOfMonth(now), lte: endOfMonth(now) },
      transferAdminFeeForId: null,
    },
  });
}

export async function countOwnedCompanies(userId: string): Promise<number> {
  return prisma.member.count({
    where: { userId, role: 'OWNER' },
  });
}

/** Highest active entitlement among companies the user owns (billing is per-owner). */
export async function getOwnerEntitlementSubscription(
  userId: string
): Promise<(SubscriptionRecord & { companyId: string }) | null> {
  const memberships = await prisma.member.findMany({
    where: { userId, role: 'OWNER' },
    include: { company: { include: { subscription: true } } },
  });

  let best: (SubscriptionRecord & { companyId: string }) | null = null;
  let bestRank = -1;

  for (const m of memberships) {
    const sub = m.company.subscription;
    if (!sub) continue;
    const effective = resolveEffectivePlan(sub);
    const rank = PLAN_RANK[effective];
    if (rank > bestRank) {
      bestRank = rank;
      best = { ...sub, companyId: m.companyId };
    }
  }

  return best;
}

export type OwnerEntitlementSeed = {
  plan: SubscriptionPlan;
  status: string;
  currentPeriodEnd: Date | null;
  trialEndsAt: Date | null;
  trialUsedAt: Date | null;
};

export function entitlementSeedFromSubscription(sub: SubscriptionRecord): OwnerEntitlementSeed {
  return {
    plan: normalizePlan(sub.plan),
    status: sub.status,
    currentPeriodEnd: sub.currentPeriodEnd,
    trialEndsAt: sub.trialEndsAt,
    trialUsedAt: sub.trialUsedAt,
  };
}

/** Propagate owner billing entitlement to all owned workspaces. */
export async function syncOwnerEntitlementToOwnedWorkspaces(
  userId: string,
  seed: OwnerEntitlementSeed,
  options?: { billingCompanyId?: string }
) {
  const owned = await prisma.member.findMany({
    where: { userId, role: 'OWNER' },
    select: { companyId: true },
  });

  for (const { companyId } of owned) {
    const isBillingSource = options?.billingCompanyId === companyId;
    await prisma.subscription.upsert({
      where: { companyId },
      create: {
        companyId,
        plan: seed.plan,
        status: seed.status,
        currentPeriodEnd: seed.currentPeriodEnd,
        trialEndsAt: seed.trialEndsAt,
        trialUsedAt: seed.trialUsedAt,
        provider: isBillingSource ? null : 'owner_entitlement',
      },
      update: {
        plan: seed.plan,
        status: seed.status,
        currentPeriodEnd: seed.currentPeriodEnd,
        trialEndsAt: seed.trialEndsAt,
        ...(isBillingSource
          ? {}
          : {
              provider: 'owner_entitlement',
              providerSubId: null,
            }),
      },
    });
  }
  await invalidateCompanySubscription(owned.map(({ companyId }) => companyId));
}

export async function activatePaidSubscription(input: {
  companyId: string;
  plan: Exclude<SubscriptionPlan, 'FREE'>;
  orderId: string;
  interval?: BillingInterval;
  periodEnd?: Date;
}) {
  const { companyId, plan, orderId } = input;
  const existing = input.interval
    ? await prisma.subscription.findUnique({
        where: { companyId },
        select: { plan: true, status: true, currentPeriodEnd: true },
      })
    : null;
  const periodEnd = input.interval
    ? nextPaidSubscriptionPeriodEnd(existing, plan, input.interval)
    : input.periodEnd ?? nextBillingPeriodEnd();

  await prisma.subscription.upsert({
    where: { companyId },
    create: {
      companyId,
      plan,
      status: 'ACTIVE',
      currentPeriodEnd: periodEnd,
      provider: 'midtrans',
      providerSubId: orderId,
      trialEndsAt: null,
    },
    update: {
      plan,
      status: 'ACTIVE',
      currentPeriodEnd: periodEnd,
      provider: 'midtrans',
      providerSubId: orderId,
      trialEndsAt: null,
    },
  });

  const owner = await prisma.member.findFirst({
    where: { companyId, role: 'OWNER' },
    select: { userId: true },
  });
  if (owner) {
    const billingSub = await prisma.subscription.findUnique({ where: { companyId } });
    if (billingSub) {
      await syncOwnerEntitlementToOwnedWorkspaces(
        owner.userId,
        entitlementSeedFromSubscription(billingSub),
        { billingCompanyId: companyId }
      );
      await prisma.subscription.update({
        where: { companyId },
        data: {
          plan,
          status: 'ACTIVE',
          currentPeriodEnd: periodEnd,
          provider: 'midtrans',
          providerSubId: orderId,
          trialEndsAt: null,
        },
      });
    }
  }

  const subscription = await prisma.subscription.findUnique({ where: { companyId } });
  await invalidateCompanySubscription([companyId]);
  return subscription;
}

export async function expireTrialsNow(): Promise<number> {
  const now = new Date();
  const expired = await prisma.subscription.findMany({
    where: {
      status: 'TRIALING',
      trialEndsAt: { lt: now },
    },
  });

  for (const sub of expired) {
    await prisma.subscription.update({
      where: { id: sub.id },
      data: {
        plan: 'FREE',
        status: 'EXPIRED',
      },
    });
  }

  await invalidateCompanySubscription(expired.map((sub) => sub.companyId));
  return expired.length;
}
