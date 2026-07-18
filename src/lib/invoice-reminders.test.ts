import { describe, expect, it, vi } from 'vitest';
import {
  buildInvoiceReminderIdempotencyKey,
  getInvoiceReminderSchedule,
} from '@/lib/invoice-reminders';

vi.mock('server-only', () => ({}));

import {
  buildInvoiceEmail,
  escapeHtml,
  escapeText,
  isValidInvoiceEmail,
  type InvoiceEmailData,
} from '@/lib/invoice-email';

describe('invoice reminder scheduling', () => {
  it('runs three days before, on due date, then every seven overdue days', () => {
    const today = '2026-07-18';
    expect(getInvoiceReminderSchedule('2026-07-21', today)).toBe('BEFORE_DUE_3');
    expect(getInvoiceReminderSchedule('2026-07-18', today)).toBe('DUE_DATE');
    expect(getInvoiceReminderSchedule('2026-07-11', today)).toBe('OVERDUE_7');
    expect(getInvoiceReminderSchedule('2026-07-04', today)).toBe('OVERDUE_14');
    expect(getInvoiceReminderSchedule('2026-07-17', today)).toBeNull();
  });

  it('builds deterministic keys from normalized calendar dates', () => {
    const first = buildInvoiceReminderIdempotencyKey({
      invoiceId: 'invoice-1',
      dueDate: new Date('2026-07-11T23:59:59Z'),
      schedule: 'OVERDUE_7',
    });
    const second = buildInvoiceReminderIdempotencyKey({
      invoiceId: 'invoice-1',
      dueDate: '2026-07-11',
      schedule: 'OVERDUE_7',
    });
    expect(first).toBe('cron-reminder:invoice-1:OVERDUE_7:2026-07-11');
    expect(second).toBe(first);
  });
});

describe('invoice email safety', () => {
  const data: InvoiceEmailData = {
    invoiceNumber: 'INV/2026/0001\r\nBcc: victim@example.com',
    issueDate: '2026-07-01',
    dueDate: '2026-07-15',
    customerName: '<script>alert(1)</script>',
    subtotal: '100000',
    discountAmount: '0',
    taxAmount: '0',
    totalAmount: '100000',
    paidAmount: '0',
    balanceDue: '100000',
    notes: '<img src=x onerror=alert(1)>',
    terms: 'Bayar & lunasi',
    company: {
      name: 'Usaha "Aman"\r\nBcc: hidden@example.com',
      address: '<b>Jalan Utama</b>',
      phone: '<svg/onload=alert(1)>',
    },
    items: [
      {
        productName: '<script>bad()</script>',
        quantity: '1',
        unit: '<em>pcs</em>',
        unitPrice: '100000',
        lineTotal: '100000',
      },
    ],
  };

  it('escapes HTML and strips unsafe subject controls', () => {
    expect(escapeHtml(`<>&"'`)).toBe('&lt;&gt;&amp;&quot;&#39;');
    expect(escapeText('a\r\nb\u0000c')).toBe('a\nbc');
    const message = buildInvoiceEmail(data, 'REMINDER');
    expect(message.subject).not.toMatch(/[\r\n]/);
    expect(message.html).not.toContain('<script>');
    expect(message.html).not.toContain('<img src=x');
    expect(message.html).toContain('&lt;script&gt;');
    expect(message.html).toContain('Bayar &amp; lunasi');
  });

  it('rejects malformed or header-injection email addresses', () => {
    expect(isValidInvoiceEmail('customer@example.com')).toBe(true);
    expect(isValidInvoiceEmail('customer@example.com\r\nBcc:x@example.com')).toBe(false);
    expect(isValidInvoiceEmail('not-an-email')).toBe(false);
  });
});
