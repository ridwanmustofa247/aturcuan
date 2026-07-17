import { addDays, differenceInCalendarDays } from 'date-fns';
import type { SubscriptionPlan, SubscriptionRecord } from './types';
import { normalizePlan, planAtLeast } from './plans';

export const TRIAL_DURATION_DAYS = 30;

export function resolveEffectivePlan(subscription: SubscriptionRecord): SubscriptionPlan {
  const storedPlan = normalizePlan(subscription.plan);

  if (subscription.status === 'TRIALING' && subscription.trialEndsAt) {
    if (subscription.trialEndsAt > new Date()) {
      // Trial grants Pro floor; paid upgrade during trial (e.g. Business) must win.
      return planAtLeast(storedPlan, 'PRO') ? storedPlan : 'PRO';
    }
    return 'FREE';
  }

  if (
    subscription.status === 'ACTIVE' ||
    subscription.status === 'PAST_DUE' ||
    subscription.status === 'CANCELED'
  ) {
    if (subscription.currentPeriodEnd && subscription.currentPeriodEnd < new Date()) {
      return 'FREE';
    }
    return storedPlan;
  }

  return 'FREE';
}

export function canStartTrial(subscription: SubscriptionRecord): boolean {
  if (subscription.trialUsedAt) return false;
  if (subscription.status === 'TRIALING') return false;
  const effective = resolveEffectivePlan(subscription);
  return effective === 'FREE';
}

export function getTrialDaysRemaining(subscription: SubscriptionRecord): number | null {
  if (subscription.status !== 'TRIALING' || !subscription.trialEndsAt) return null;
  const days = differenceInCalendarDays(subscription.trialEndsAt, new Date());
  return Math.max(0, days);
}

export function buildTrialEndDate(from = new Date()): Date {
  return addDays(from, TRIAL_DURATION_DAYS);
}
