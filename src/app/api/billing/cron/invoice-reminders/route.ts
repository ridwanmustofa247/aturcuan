import { NextResponse } from 'next/server';
import { deliverInvoiceEmail } from '@/lib/invoice-email';
import {
  buildInvoiceReminderIdempotencyKey,
  getInvoiceReminderSchedule,
} from '@/lib/invoice-reminders';
import { dateOnlyToUtc } from '@/lib/invoices';
import { prisma } from '@/lib/prisma';
import { verifyCronRequest } from '@/lib/cron-auth';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

const DAY_MS = 86_400_000;

export async function POST(req: Request) {
  if (!verifyCronRequest(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  const today = dateOnlyToUtc(todayKey);
  const threeDaysAhead = new Date(today.getTime() + 3 * DAY_MS);

  const overdue = await prisma.invoice.updateMany({
    where: {
      status: { in: ['SENT', 'PARTIAL'] },
      dueDate: { lt: today },
      balanceDue: { gt: 0 },
    },
    data: { status: 'OVERDUE', version: { increment: 1 } },
  });

  const invoices = await prisma.invoice.findMany({
    where: {
      status: { in: ['SENT', 'PARTIAL', 'OVERDUE'] },
      balanceDue: { gt: 0 },
      dueDate: { lte: threeDaysAhead },
    },
    select: { id: true, companyId: true, dueDate: true },
    orderBy: [{ companyId: 'asc' }, { dueDate: 'asc' }, { id: 'asc' }],
  });
  await Promise.all(
    [...new Set(invoices.map((invoice) => invoice.companyId))].map((companyId) =>
      invalidateCompanyDependencies(companyId, ['invoice-data'])
    )
  );

  const results = { considered: invoices.length, sent: 0, failed: 0, duplicate: 0, skipped: 0 };
  for (const invoice of invoices) {
    const schedule = getInvoiceReminderSchedule(invoice.dueDate, today);
    if (!schedule) {
      results.skipped += 1;
      continue;
    }
    try {
      const delivery = await deliverInvoiceEmail({
        companyId: invoice.companyId,
        invoiceId: invoice.id,
        kind: 'REMINDER',
        idempotencyKey: buildInvoiceReminderIdempotencyKey({
          invoiceId: invoice.id,
          dueDate: invoice.dueDate,
          schedule,
        }),
      });
      if (delivery.duplicate) results.duplicate += 1;
      else if (delivery.sent) results.sent += 1;
      else results.failed += 1;
    } catch (error) {
      results.failed += 1;
      console.error(`[invoice-reminders] ${invoice.id}`, error);
    }
  }

  return NextResponse.json({
    ok: true,
    date: todayKey,
    markedOverdue: overdue.count,
    ...results,
  });
}
