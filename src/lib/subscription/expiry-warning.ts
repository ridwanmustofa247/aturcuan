import type { SubscriptionPlan, SubscriptionStatus } from './types';

export const SUBSCRIPTION_EXPIRY_WARNING_DAYS = 7;

const DAY_MS = 86_400_000;
const PAID_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  'ACTIVE',
  'PAST_DUE',
  'CANCELED',
];

type DateInput = Date | string;

export type SubscriptionExpiryWarningInput = {
  plan: SubscriptionPlan | string | null | undefined;
  status: SubscriptionStatus | string | null | undefined;
  currentPeriodEnd: DateInput | null | undefined;
  now?: DateInput;
};

function toTimestamp(value: DateInput): number | null {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function getSubscriptionDaysRemaining(
  currentPeriodEnd: DateInput | null | undefined,
  now: DateInput = new Date()
): number | null {
  if (!currentPeriodEnd) return null;

  const endTimestamp = toTimestamp(currentPeriodEnd);
  const nowTimestamp = toTimestamp(now);
  if (endTimestamp === null || nowTimestamp === null) return null;

  return Math.ceil((endTimestamp - nowTimestamp) / DAY_MS);
}

export function getSubscriptionExpiryWarningDays(
  input: SubscriptionExpiryWarningInput
): number | null {
  if (
    input.plan === 'FREE' ||
    input.status === 'TRIALING' ||
    input.status === 'EXPIRED' ||
    !PAID_SUBSCRIPTION_STATUSES.includes(input.status as SubscriptionStatus)
  ) {
    return null;
  }

  const daysRemaining = getSubscriptionDaysRemaining(input.currentPeriodEnd, input.now);
  if (
    daysRemaining === null ||
    daysRemaining < 0 ||
    daysRemaining > SUBSCRIPTION_EXPIRY_WARNING_DAYS
  ) {
    return null;
  }

  return daysRemaining;
}

export function shouldShowSubscriptionExpiryWarning(
  input: SubscriptionExpiryWarningInput
): boolean {
  return getSubscriptionExpiryWarningDays(input) !== null;
}
