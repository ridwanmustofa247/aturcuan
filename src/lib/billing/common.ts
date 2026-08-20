import { addMonths, addYears } from 'date-fns';
import { randomUUID } from 'crypto';
import type { BillingInterval, SubscriptionPlan } from '@/lib/subscription/types';
import { PAID_PLANS } from '@/lib/subscription/types';

export function normalizeBillingInterval(value: unknown): BillingInterval {
  return value === 'yearly' ? 'yearly' : 'monthly';
}

export function nextBillingPeriodEnd(from = new Date(), interval: BillingInterval = 'monthly') {
  return interval === 'yearly' ? addYears(from, 1) : addMonths(from, 1);
}

export function buildOrderId(
  companyId: string,
  plan: string,
  interval: BillingInterval = 'monthly'
) {
  const suffix = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`;
  const intervalTag = interval === 'yearly' ? 'Y' : 'M';
  // Midtrans Snap caps order_id at 50 chars. The full mapping lives in BillingCheckoutSession.
  return `AC-${companyId.slice(0, 8)}-${plan}-${intervalTag}-${suffix}`.replace(
    /[^a-zA-Z0-9-]/g,
    ''
  );
}

export function parseIntervalFromOrderId(orderId: string): BillingInterval {
  return /-(Y|yearly)-/i.test(orderId) ? 'yearly' : 'monthly';
}

export function parseOrderMetadata(orderId: string): {
  companyId: string | null;
  plan: (typeof PAID_PLANS)[number] | null;
  interval: BillingInterval;
} {
  const match = orderId.match(
    /^AC-(.+)-(BASIC|PRO|BUSINESS)-(M|Y)-([a-zA-Z0-9]+)$/i
  );
  if (!match) {
    return {
      companyId: null,
      plan: null,
      interval: parseIntervalFromOrderId(orderId),
    };
  }

  const plan = match[2].toUpperCase() as SubscriptionPlan;
  const paidPlan = PAID_PLANS.includes(plan as (typeof PAID_PLANS)[number])
    ? (plan as (typeof PAID_PLANS)[number])
    : null;

  return {
    companyId: match[1],
    plan: paidPlan,
    interval: match[3].toUpperCase() === 'Y' ? 'yearly' : 'monthly',
  };
}

type ExistingSubscriptionForRenewal = {
  plan?: string | null;
  status?: string | null;
  currentPeriodEnd?: Date | null;
};

/**
 * Keeps an already-active subscription's remaining time when the owner buys
 * the same plan again. Expired subscriptions start a fresh period from now.
 */
export function nextPaidSubscriptionPeriodEnd(
  existing: ExistingSubscriptionForRenewal | null | undefined,
  plan: Exclude<SubscriptionPlan, 'FREE'>,
  interval: BillingInterval,
  now = new Date()
) {
  const existingPeriodEnd = existing?.currentPeriodEnd;
  const canExtendExistingPeriod = Boolean(
    existing?.plan === plan &&
      existing?.status !== 'TRIALING' &&
      existingPeriodEnd &&
      existingPeriodEnd > now
  );

  const baseDate = canExtendExistingPeriod && existingPeriodEnd ? existingPeriodEnd : now;
  return nextBillingPeriodEnd(baseDate, interval);
}
