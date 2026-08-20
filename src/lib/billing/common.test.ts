import { describe, expect, it } from 'vitest';
import { nextPaidSubscriptionPeriodEnd } from './common';

const now = new Date('2026-08-20T00:00:00.000Z');

describe('paid subscription period calculation', () => {
  it('starts a new monthly period for a first purchase', () => {
    expect(
      nextPaidSubscriptionPeriodEnd(null, 'PRO', 'monthly', now).toISOString()
    ).toBe('2026-09-20T00:00:00.000Z');
  });

  it('extends the existing period when renewing the same active plan', () => {
    expect(
      nextPaidSubscriptionPeriodEnd(
        {
          plan: 'PRO',
          status: 'ACTIVE',
          currentPeriodEnd: new Date('2026-09-30T00:00:00.000Z'),
        },
        'PRO',
        'monthly',
        now
      ).toISOString()
    ).toBe('2026-10-30T00:00:00.000Z');
  });

  it('starts from now when the old period has expired or is still a trial', () => {
    expect(
      nextPaidSubscriptionPeriodEnd(
        {
          plan: 'PRO',
          status: 'EXPIRED',
          currentPeriodEnd: new Date('2026-08-19T00:00:00.000Z'),
        },
        'PRO',
        'yearly',
        now
      ).toISOString()
    ).toBe('2027-08-20T00:00:00.000Z');

    expect(
      nextPaidSubscriptionPeriodEnd(
        {
          plan: 'PRO',
          status: 'TRIALING',
          currentPeriodEnd: new Date('2026-08-30T00:00:00.000Z'),
        },
        'PRO',
        'monthly',
        now
      ).toISOString()
    ).toBe('2026-09-20T00:00:00.000Z');
  });
});
