import { describe, expect, it } from 'vitest';
import {
  allocatePaymentFifo,
  calculateInvoiceBalance,
  calculateInvoiceLine,
  calculateInvoiceTotals,
  canTransitionInvoiceStatus,
  dateOnlyToUtc,
  deriveInvoiceStatus,
  formatInvoiceNumber,
  isDateOnly,
  money,
  utcDateOnlyKey,
  validatePaymentAllocations,
} from '@/lib/invoices';

describe('invoice Decimal calculations', () => {
  it('rounds money half-up without binary floating-point drift', () => {
    expect(money('1.005').toFixed(2)).toBe('1.01');
    expect(money('2.004').toFixed(2)).toBe('2.00');
  });

  it('calculates line tax after discount and clamps excessive discounts', () => {
    const line = calculateInvoiceLine({
      quantity: '2.5',
      unitPrice: '10000.005',
      discountAmount: '5000',
      taxRate: '11',
    });
    expect(line.grossAmount.toFixed(2)).toBe('25000.03');
    expect(line.taxAmount.toFixed(2)).toBe('2200.00');
    expect(line.lineTotal.toFixed(2)).toBe('22200.03');

    const clamped = calculateInvoiceLine({
      quantity: 1,
      unitPrice: 100,
      discountAmount: 999,
    });
    expect(clamped.discountAmount.toFixed(2)).toBe('100.00');
    expect(clamped.lineTotal.toFixed(2)).toBe('0.00');
  });

  it('aggregates totals and caps the additional discount at zero total', () => {
    const totals = calculateInvoiceTotals(
      [{ quantity: 2, unitPrice: 100, discountAmount: 10, taxRate: 10 }],
      999
    );
    expect(totals.subtotal.toFixed(2)).toBe('200.00');
    expect(totals.taxAmount.toFixed(2)).toBe('19.00');
    expect(totals.discountAmount.toFixed(2)).toBe('219.00');
    expect(totals.totalAmount.toFixed(2)).toBe('0.00');
  });
});

describe('invoice balances and statuses', () => {
  it('reports due and overpaid balances exactly', () => {
    expect(calculateInvoiceBalance('100.00', '40.25').balanceDue.toFixed(2)).toBe('59.75');
    expect(calculateInvoiceBalance('100', '125').overpaidAmount.toFixed(2)).toBe('25.00');
  });

  it('derives partial, paid, and overdue statuses at date boundaries', () => {
    expect(
      deriveInvoiceStatus({
        currentStatus: 'SENT',
        totalAmount: 100,
        paidAmount: 0,
        dueDate: '2026-07-18',
        today: '2026-07-18',
      })
    ).toBe('SENT');
    expect(
      deriveInvoiceStatus({
        currentStatus: 'SENT',
        totalAmount: 100,
        paidAmount: 10,
        dueDate: '2026-07-18',
        today: '2026-07-18',
      })
    ).toBe('PARTIAL');
    expect(
      deriveInvoiceStatus({
        currentStatus: 'SENT',
        totalAmount: 100,
        paidAmount: 100,
        dueDate: '2026-07-01',
        today: '2026-07-18',
      })
    ).toBe('PAID');
    expect(
      deriveInvoiceStatus({
        currentStatus: 'PARTIAL',
        totalAmount: 100,
        paidAmount: 10,
        dueDate: '2026-07-17',
        today: '2026-07-18',
      })
    ).toBe('OVERDUE');
  });

  it('allows only the declared lifecycle transitions', () => {
    expect(canTransitionInvoiceStatus('DRAFT', 'SENT')).toBe(true);
    expect(canTransitionInvoiceStatus('OVERDUE', 'PAID')).toBe(true);
    expect(canTransitionInvoiceStatus('PAID', 'SENT')).toBe(false);
    expect(canTransitionInvoiceStatus('CANCELED', 'DRAFT')).toBe(false);
  });
});

describe('UTC date-only handling', () => {
  it('validates real calendar dates and preserves UTC boundaries', () => {
    expect(isDateOnly('2024-02-29')).toBe(true);
    expect(isDateOnly('2025-02-29')).toBe(false);
    expect(dateOnlyToUtc('2026-01-01').toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(utcDateOnlyKey(new Date('2025-12-31T23:59:59.999Z'))).toBe('2025-12-31');
    expect(utcDateOnlyKey(new Date('2026-01-01T00:00:00.000Z'))).toBe('2026-01-01');
  });
});

describe('payment allocation', () => {
  it('allocates FIFO by due date and invoice id', () => {
    const result = allocatePaymentFifo('125', [
      { invoiceId: 'b', dueDate: '2026-07-01', balanceDue: 50 },
      { invoiceId: 'a', dueDate: '2026-07-01', balanceDue: 100 },
      { invoiceId: 'c', dueDate: '2026-08-01', balanceDue: 100 },
    ]);
    expect(result.allocations.map((entry) => [entry.invoiceId, entry.amount.toFixed(2)])).toEqual([
      ['a', '100.00'],
      ['b', '25.00'],
    ]);
    expect(result.unallocatedAmount.toFixed(2)).toBe('0.00');
  });

  it('rejects duplicate, zero, and over-allocated entries', () => {
    expect(() =>
      validatePaymentAllocations(100, [
        { invoiceId: 'a', amount: 50 },
        { invoiceId: 'a', amount: 25 },
      ])
    ).toThrow(/only once/);
    expect(() => validatePaymentAllocations(100, [{ invoiceId: 'a', amount: 0 }])).toThrow(
      /positive/
    );
    expect(() => validatePaymentAllocations(100, [{ invoiceId: 'a', amount: 101 }])).toThrow(
      /exceed/
    );
  });
});

describe('invoice numbering', () => {
  it('uses uppercase prefix, UTC year, and padded sequence', () => {
    expect(
      formatInvoiceNumber({
        sequence: 42,
        issueDate: new Date('2026-12-31T23:59:59Z'),
        prefix: ' inv-id ',
        sequenceWidth: 6,
      })
    ).toBe('INV-ID/2026/000042');
    expect(() => formatInvoiceNumber({ sequence: 0 })).toThrow(/positive integer/);
    expect(() => formatInvoiceNumber({ sequence: 1, prefix: 'INV X' })).toThrow(/prefix/);
  });
});
