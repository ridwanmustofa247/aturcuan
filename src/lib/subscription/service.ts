import { startOfMonth, endOfMonth } from 'date-fns';
import { prisma } from '@/lib/prisma';
import type { SubscriptionPlan, SubscriptionRecord } from './types';
import { resolveEffectivePlan } from './trial';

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
    },
  });
}

export async function countOwnedCompanies(userId: string): Promise<number> {
  return prisma.member.count({
    where: { userId, role: 'OWNER' },
  });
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

  return expired.length;
}
