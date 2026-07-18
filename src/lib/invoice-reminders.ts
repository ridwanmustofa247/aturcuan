import { dateOnlyToUtc, utcDateOnlyKey } from '@/lib/invoices';

const DAY_MS = 86_400_000;

export type InvoiceReminderSchedule =
  | 'BEFORE_DUE_3'
  | 'DUE_DATE'
  | `OVERDUE_${number}`;

export function getInvoiceReminderSchedule(
  dueDate: Date | string,
  today: Date | string
): InvoiceReminderSchedule | null {
  const due = dateOnlyToUtc(utcDateOnlyKey(dueDate));
  const current = dateOnlyToUtc(utcDateOnlyKey(today));
  const daysPastDue = Math.round((current.getTime() - due.getTime()) / DAY_MS);
  if (daysPastDue === -3) return 'BEFORE_DUE_3';
  if (daysPastDue === 0) return 'DUE_DATE';
  if (daysPastDue > 0 && daysPastDue % 7 === 0) return `OVERDUE_${daysPastDue}`;
  return null;
}

export function buildInvoiceReminderIdempotencyKey(params: {
  invoiceId: string;
  dueDate: Date | string;
  schedule: InvoiceReminderSchedule;
}): string {
  return `cron-reminder:${params.invoiceId}:${params.schedule}:${utcDateOnlyKey(params.dueDate)}`;
}
