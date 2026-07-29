import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { BillingInterval, SubscriptionPlan } from '@/lib/subscription/types';

export type PaidPlan = Exclude<SubscriptionPlan, 'FREE'>;

export const INITIAL_PLAN_PRICES_IDR: Record<
  PaidPlan,
  { monthlyAmount: number; yearlyAmount: number }
> = {
  BASIC: { monthlyAmount: 29_000, yearlyAmount: 290_000 },
  PRO: { monthlyAmount: 79_000, yearlyAmount: 790_000 },
  BUSINESS: { monthlyAmount: 199_000, yearlyAmount: 1_990_000 },
};

export const INITIAL_PRICE_EFFECTIVE_FROM = new Date('2026-01-01T00:00:00.000Z');

type PricingClient = Pick<Prisma.TransactionClient, 'planPriceVersion'>;

export async function ensureInitialPlanPrices(client: PricingClient = prisma) {
  let seeded: number;
  try {
    seeded = await client.planPriceVersion.count({
      where: {
        plan: { in: ['BASIC', 'PRO', 'BUSINESS'] },
        effectiveFrom: INITIAL_PRICE_EFFECTIVE_FROM,
      },
    });
  } catch (error) {
    const detail = error as {
      name?: string;
      code?: string;
      message?: string;
      meta?: unknown;
    };
    console.error(
      `[plan-pricing] failed to read initial prices: ${detail.name || 'Error'} ` +
        `${detail.code || 'NO_CODE'} ${detail.message || String(error)} ` +
        `${detail.meta ? JSON.stringify(detail.meta) : ''}`
    );
    throw error;
  }
  if (seeded >= 3) return;

  await client.planPriceVersion.createMany({
    data: (Object.entries(INITIAL_PLAN_PRICES_IDR) as Array<
      [PaidPlan, { monthlyAmount: number; yearlyAmount: number }]
    >).map(([plan, price]) => ({
      plan,
      ...price,
      effectiveFrom: INITIAL_PRICE_EFFECTIVE_FROM,
    })),
    skipDuplicates: true,
  });
}

export async function getActivePlanPrice(
  plan: PaidPlan,
  at = new Date(),
  client: PricingClient = prisma
) {
  await ensureInitialPlanPrices(client);
  const version = await client.planPriceVersion.findFirst({
    where: {
      plan,
      effectiveFrom: { lte: at },
      canceledAt: null,
    },
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
  });
  if (!version) throw new Error(`Harga aktif untuk plan ${plan} tidak ditemukan`);
  return version;
}

export async function getActivePlanPrices(at = new Date()) {
  await ensureInitialPlanPrices();
  const plans: PaidPlan[] = ['BASIC', 'PRO', 'BUSINESS'];
  const rows = await prisma.planPriceVersion.findMany({
    where: {
      plan: { in: plans },
      effectiveFrom: { lte: at },
      canceledAt: null,
    },
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
  });
  const entries = plans.map((plan) => {
    const version = rows.find((row) => row.plan === plan);
    if (!version) throw new Error(`Harga aktif untuk plan ${plan} tidak ditemukan`);
    return [plan, version] as const;
  });
  return Object.fromEntries(entries) as Record<
    PaidPlan,
    Awaited<ReturnType<typeof getActivePlanPrice>>
  >;
}

export function amountForInterval(
  price: { monthlyAmount: number; yearlyAmount: number },
  interval: BillingInterval
) {
  return interval === 'yearly' ? price.yearlyAmount : price.monthlyAmount;
}
