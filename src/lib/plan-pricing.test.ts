import { describe, expect, it } from 'vitest';
import {
  amountForInterval,
  INITIAL_PLAN_PRICES_IDR,
} from '@/lib/plan-pricing';

describe('plan pricing', () => {
  it('provides the approved initial monthly and yearly prices', () => {
    expect(INITIAL_PLAN_PRICES_IDR).toEqual({
      BASIC: { monthlyAmount: 29_000, yearlyAmount: 290_000 },
      PRO: { monthlyAmount: 79_000, yearlyAmount: 790_000 },
      BUSINESS: { monthlyAmount: 199_000, yearlyAmount: 1_990_000 },
    });
  });

  it('selects monthly and yearly amounts independently', () => {
    const price = { monthlyAmount: 31_000, yearlyAmount: 305_000 };
    expect(amountForInterval(price, 'monthly')).toBe(31_000);
    expect(amountForInterval(price, 'yearly')).toBe(305_000);
  });
});
