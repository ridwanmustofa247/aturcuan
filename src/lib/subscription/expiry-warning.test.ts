import { describe, expect, it } from 'vitest';
import {
  getSubscriptionDaysRemaining,
  getSubscriptionExpiryWarningDays,
  shouldShowSubscriptionExpiryWarning,
} from '@/lib/subscription/expiry-warning';

const now = new Date('2026-08-18T00:00:00.000Z');

describe('subscription expiry warning', () => {
  it('calculates remaining days from the period end', () => {
    expect(getSubscriptionDaysRemaining('2026-08-25T00:00:00.000Z', now)).toBe(7);
    expect(getSubscriptionDaysRemaining('2026-08-19T12:00:00.000Z', now)).toBe(2);
    expect(getSubscriptionDaysRemaining('not-a-date', now)).toBeNull();
  });

  it('shows the warning only for paid plans within seven days of expiry', () => {
    expect(
      getSubscriptionExpiryWarningDays({
        plan: 'PRO',
        status: 'ACTIVE',
        currentPeriodEnd: '2026-08-25T00:00:00.000Z',
        now,
      })
    ).toBe(7);
    expect(
      shouldShowSubscriptionExpiryWarning({
        plan: 'BASIC',
        status: 'CANCELED',
        currentPeriodEnd: '2026-08-18T00:00:00.000Z',
        now,
      })
    ).toBe(true);
    expect(
      shouldShowSubscriptionExpiryWarning({
        plan: 'BUSINESS',
        status: 'ACTIVE',
        currentPeriodEnd: '2026-08-26T00:00:00.000Z',
        now,
      })
    ).toBe(false);
  });

  it('does not duplicate the trial banner or warn for free and expired plans', () => {
    const common = {
      currentPeriodEnd: '2026-08-20T00:00:00.000Z',
      now,
    };
    expect(shouldShowSubscriptionExpiryWarning({ plan: 'PRO', status: 'TRIALING', ...common })).toBe(false);
    expect(shouldShowSubscriptionExpiryWarning({ plan: 'FREE', status: 'ACTIVE', ...common })).toBe(false);
    expect(shouldShowSubscriptionExpiryWarning({ plan: 'PRO', status: 'EXPIRED', ...common })).toBe(false);
  });
});
