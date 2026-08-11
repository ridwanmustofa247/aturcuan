import { describe, expect, it } from 'vitest';
import {
  allocateRepaymentOldestFirst,
  suggestedRepaymentAmount,
  wouldCreateAdvanceCycle,
} from './pocket-advance-rules';

describe('pocket advance cycle protection', () => {
  it('rejects a direct cycle', () => {
    expect(
      wouldCreateAdvanceCycle(
        [{ borrowerPocketId: 'operasional', lenderPocketId: 'cadangan' }],
        'cadangan',
        'operasional'
      )
    ).toBe(true);
  });

  it('rejects an indirect cycle', () => {
    expect(
      wouldCreateAdvanceCycle(
        [
          { borrowerPocketId: 'a', lenderPocketId: 'b' },
          { borrowerPocketId: 'b', lenderPocketId: 'c' },
        ],
        'c',
        'a'
      )
    ).toBe(true);
  });

  it('allows another advance in the same direction', () => {
    expect(
      wouldCreateAdvanceCycle(
        [{ borrowerPocketId: 'a', lenderPocketId: 'b' }],
        'a',
        'b'
      )
    ).toBe(false);
  });
});

describe('pocket advance repayment allocation', () => {
  it('allocates repayment to the oldest advances first', () => {
    expect(
      allocateRepaymentOldestFirst(
        [
          {
            id: 'newer',
            outstandingAmount: 80,
            date: new Date('2026-02-01'),
          },
          {
            id: 'older',
            outstandingAmount: 120,
            date: new Date('2026-01-01'),
          },
        ],
        150
      )
    ).toEqual([
      { pocketAdvanceId: 'older', amount: 120 },
      { pocketAdvanceId: 'newer', amount: 30 },
    ]);
  });
});

describe('pocket advance repayment recommendations', () => {
  it('does not recommend repayment below the safe balance', () => {
    expect(
      suggestedRepaymentAmount({
        borrowerBalance: 50,
        minimumSafeBalance: 500,
        outstandingAmount: 200,
      })
    ).toBe(0);
  });

  it('recommends only the surplus above the safe balance', () => {
    expect(
      suggestedRepaymentAmount({
        borrowerBalance: 600,
        minimumSafeBalance: 500,
        outstandingAmount: 200,
      })
    ).toBe(100);
  });

  it('caps a recommendation by outstanding and account balances', () => {
    expect(
      suggestedRepaymentAmount({
        borrowerBalance: 900,
        minimumSafeBalance: 500,
        outstandingAmount: 200,
        accountBalance: 125,
      })
    ).toBe(125);
  });

  it('requires a configured safe balance for automatic recommendations', () => {
    expect(
      suggestedRepaymentAmount({
        borrowerBalance: 900,
        minimumSafeBalance: null,
        outstandingAmount: 200,
      })
    ).toBe(0);
  });

  it('caps the safe surplus at the remaining outstanding amount', () => {
    expect(
      suggestedRepaymentAmount({
        borrowerBalance: 800,
        minimumSafeBalance: 500,
        outstandingAmount: 200,
      })
    ).toBe(200);
  });
});
