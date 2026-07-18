import 'server-only';
import { sendMail } from '@/lib/email-verification';
import { isPrismaUniqueConflict } from '@/lib/invoices';
import { prisma } from '@/lib/prisma';

export type InvoiceEmailKind = 'INVOICE' | 'REMINDER';

export type InvoiceEmailData = {
  invoiceNumber: string;
  issueDate: Date | string;
  dueDate: Date | string;
  customerName: string;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  notes?: string | null;
  terms?: string | null;
  company: {
    name: string;
    address?: string | null;
    phone?: string | null;
  };
  items: Array<{
    productName: string;
    quantity: string;
    unit?: string | null;
    unitPrice: string;
    lineTotal: string;
  }>;
};

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Normalizes untrusted values for plain-text email bodies and subjects. */
export function escapeText(value: unknown): string {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
}

export function isValidInvoiceEmail(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const email = value.trim();
  return (
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    !/[\r\n]/.test(email)
  );
}

function formatIdr(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new Error('Nominal invoice tidak valid');
  const fraction = (match[3] || '').padEnd(2, '0');
  const rounded = BigInt(match[2]) + (fraction[0] >= '5' ? BigInt(1) : BigInt(0));
  const grouped = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${match[1] ? '-' : ''}Rp${grouped}`;
}

function formatDate(value: Date | string) {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value));
}

function plainLine(value: unknown) {
  return escapeText(value).replace(/\n/g, ' ').trim();
}

export function buildInvoiceEmail(
  data: InvoiceEmailData,
  kind: InvoiceEmailKind
): { subject: string; html: string; text: string } {
  const reminder = kind === 'REMINDER';
  const companyName = plainLine(data.company.name);
  const customerName = plainLine(data.customerName);
  const invoiceNumber = plainLine(data.invoiceNumber);
  const subject = reminder
    ? `Pengingat invoice ${invoiceNumber} dari ${companyName}`
    : `Invoice ${invoiceNumber} dari ${companyName}`;
  const opening = reminder
    ? `Ini adalah pengingat bahwa invoice ${invoiceNumber} memiliki sisa tagihan ${formatIdr(data.balanceDue)} dengan jatuh tempo ${formatDate(data.dueDate)}.`
    : `Berikut rincian invoice ${invoiceNumber} yang diterbitkan oleh ${companyName}.`;

  const itemRows = data.items
    .map(
      (item) => `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(item.productName)}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;">${escapeHtml(item.quantity)}${item.unit ? ` ${escapeHtml(item.unit)}` : ''}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;">${escapeHtml(formatIdr(item.unitPrice))}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;">${escapeHtml(formatIdr(item.lineTotal))}</td>
        </tr>`
    )
    .join('');

  const totalRows: Array<[string, string]> = [
    ['Subtotal', formatIdr(data.subtotal)],
    ['Diskon', `-${formatIdr(data.discountAmount)}`],
    ['Pajak', formatIdr(data.taxAmount)],
    ['Total', formatIdr(data.totalAmount)],
    ['Dibayar', `-${formatIdr(data.paidAmount)}`],
    ['Sisa tagihan', formatIdr(data.balanceDue)],
  ];
  const totalsHtml = totalRows
    .map(
      ([label, value], index) => `
        <tr>
          <td style="padding:5px 8px;color:#6b7280;">${escapeHtml(label)}</td>
          <td style="padding:5px 8px;text-align:right;${index >= 3 ? 'font-weight:700;color:#111827;' : ''}">${escapeHtml(value)}</td>
        </tr>`
    )
    .join('');

  const html = `
    <div style="background:#f3f4f6;padding:24px;font-family:Arial,sans-serif;color:#111827;line-height:1.55;">
      <div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
        <div style="height:7px;background:#059669;"></div>
        <div style="padding:24px;">
          <div style="font-size:20px;font-weight:700;color:#059669;">${escapeHtml(companyName)}</div>
          <h1 style="font-size:22px;margin:24px 0 8px;">${reminder ? 'Pengingat pembayaran' : 'Invoice'}</h1>
          <p>Halo ${escapeHtml(customerName)},</p>
          <p>${escapeHtml(opening)}</p>
          <table style="width:100%;margin:20px 0;border-collapse:collapse;">
            <tr><td style="color:#6b7280;">Nomor invoice</td><td style="text-align:right;font-weight:600;">${escapeHtml(invoiceNumber)}</td></tr>
            <tr><td style="color:#6b7280;">Tanggal terbit</td><td style="text-align:right;">${escapeHtml(formatDate(data.issueDate))}</td></tr>
            <tr><td style="color:#6b7280;">Jatuh tempo</td><td style="text-align:right;">${escapeHtml(formatDate(data.dueDate))}</td></tr>
          </table>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <thead style="background:#ecfdf5;color:#065f46;"><tr>
              <th style="padding:10px 8px;text-align:left;">Item</th>
              <th style="padding:10px 8px;text-align:right;">Jumlah</th>
              <th style="padding:10px 8px;text-align:right;">Harga</th>
              <th style="padding:10px 8px;text-align:right;">Total</th>
            </tr></thead>
            <tbody>${itemRows}</tbody>
          </table>
          <table style="width:290px;margin:18px 0 18px auto;border-collapse:collapse;font-size:14px;">${totalsHtml}</table>
          ${data.notes ? `<div style="margin-top:18px;"><strong>Catatan</strong><div style="white-space:pre-wrap;">${escapeHtml(data.notes)}</div></div>` : ''}
          ${data.terms ? `<div style="margin-top:18px;"><strong>Syarat pembayaran</strong><div style="white-space:pre-wrap;">${escapeHtml(data.terms)}</div></div>` : ''}
          <p style="margin-top:24px;">Jika pembayaran sudah dilakukan, abaikan pengingat ini atau hubungi ${escapeHtml(companyName)}${data.company.phone ? ` di ${escapeHtml(data.company.phone)}` : ''}.</p>
        </div>
        <div style="padding:16px 24px;background:#f9fafb;color:#6b7280;font-size:12px;">
          ${escapeHtml(data.company.address || companyName)}
        </div>
      </div>
    </div>`;

  const itemsText = data.items
    .map(
      (item) =>
        `- ${plainLine(item.productName)} — ${plainLine(item.quantity)}${item.unit ? ` ${plainLine(item.unit)}` : ''} × ${formatIdr(item.unitPrice)} = ${formatIdr(item.lineTotal)}`
    )
    .join('\n');
  const totalsText = totalRows.map(([label, value]) => `${label}: ${value}`).join('\n');
  const text = [
    `Halo ${customerName},`,
    '',
    opening,
    '',
    `Nomor invoice: ${invoiceNumber}`,
    `Tanggal terbit: ${formatDate(data.issueDate)}`,
    `Jatuh tempo: ${formatDate(data.dueDate)}`,
    '',
    itemsText,
    '',
    totalsText,
    data.notes ? `\nCatatan:\n${escapeText(data.notes)}` : '',
    data.terms ? `\nSyarat pembayaran:\n${escapeText(data.terms)}` : '',
    '',
    `Salam,\n${companyName}`,
  ].join('\n');

  return { subject, html, text };
}

const DELIVERABLE_STATUSES = ['SENT', 'PARTIAL', 'OVERDUE'] as const;

export type InvoiceDeliveryResult = {
  sent: boolean;
  duplicate: boolean;
  error?: string;
  statusCode?: number;
};

/**
 * Reserves a unique log row before SMTP, then performs the side effect outside
 * a transaction. A repeated idempotency key never sends a second message.
 */
export async function deliverInvoiceEmail(params: {
  companyId: string;
  invoiceId: string;
  kind: InvoiceEmailKind;
  idempotencyKey: string;
}): Promise<InvoiceDeliveryResult> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: params.invoiceId, companyId: params.companyId },
    select: {
      id: true,
      status: true,
      invoiceNumber: true,
      issueDate: true,
      dueDate: true,
      customerName: true,
      customerEmail: true,
      subtotal: true,
      discountAmount: true,
      taxAmount: true,
      totalAmount: true,
      paidAmount: true,
      balanceDue: true,
      notes: true,
      terms: true,
      company: { select: { name: true, address: true, phone: true } },
      items: {
        orderBy: { lineNumber: 'asc' },
        select: {
          productName: true,
          quantity: true,
          unit: true,
          unitPrice: true,
          lineTotal: true,
        },
      },
    },
  });
  if (!invoice) {
    return { sent: false, duplicate: false, error: 'Invoice tidak ditemukan', statusCode: 404 };
  }
  if (!(DELIVERABLE_STATUSES as readonly string[]).includes(invoice.status)) {
    return {
      sent: false,
      duplicate: false,
      error: 'Email hanya dapat dikirim untuk invoice terkirim, sebagian, atau jatuh tempo',
      statusCode: 400,
    };
  }

  const recipient = invoice.customerEmail?.trim() || '';
  let logId: string;
  let messageDelivered = false;
  try {
    const log = await prisma.invoiceReminderLog.create({
      data: {
        companyId: params.companyId,
        invoiceId: invoice.id,
        kind: params.kind,
        channel: 'EMAIL',
        recipient,
        status: 'PENDING',
        idempotencyKey: params.idempotencyKey,
      },
      select: { id: true },
    });
    logId = log.id;
  } catch (error) {
    if (!isPrismaUniqueConflict(error)) throw error;
    const existing = await prisma.invoiceReminderLog.findFirst({
      where: { companyId: params.companyId, idempotencyKey: params.idempotencyKey },
      select: { status: true, errorMessage: true },
    });
    return {
      sent: existing?.status === 'SENT',
      duplicate: true,
      error: existing?.errorMessage || (existing?.status === 'PENDING' ? 'Email sedang diproses' : undefined),
      statusCode: existing?.status === 'PENDING' ? 409 : undefined,
    };
  }

  if (!isValidInvoiceEmail(recipient)) {
    const error = 'Alamat email pelanggan tidak valid';
    await prisma.invoiceReminderLog.update({
      where: { id: logId },
      data: { status: 'FAILED', errorMessage: error },
    });
    return { sent: false, duplicate: false, error, statusCode: 400 };
  }

  try {
    const message = buildInvoiceEmail(
      {
        invoiceNumber: invoice.invoiceNumber,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        customerName: invoice.customerName,
        subtotal: invoice.subtotal.toString(),
        discountAmount: invoice.discountAmount.toString(),
        taxAmount: invoice.taxAmount.toString(),
        totalAmount: invoice.totalAmount.toString(),
        paidAmount: invoice.paidAmount.toString(),
        balanceDue: invoice.balanceDue.toString(),
        notes: invoice.notes,
        terms: invoice.terms,
        company: invoice.company,
        items: invoice.items.map((item) => ({
          ...item,
          quantity: item.quantity.toString(),
          unitPrice: item.unitPrice.toString(),
          lineTotal: item.lineTotal.toString(),
        })),
      },
      params.kind
    );

    const result = await sendMail({ to: recipient, ...message });
    messageDelivered = result.sent;
    const now = new Date();
    await prisma.invoiceReminderLog.update({
      where: { id: logId },
      data: result.sent
        ? { status: 'SENT', sentAt: now, errorMessage: null }
        : { status: 'FAILED', errorMessage: (result.error || 'Gagal mengirim email').slice(0, 2000) },
    });
    if (result.sent) {
      await prisma.invoice.updateMany({
        where: {
          id: invoice.id,
          companyId: params.companyId,
          status: { in: [...DELIVERABLE_STATUSES] },
          sentAt: null,
        },
        data: { sentAt: now, version: { increment: 1 } },
      });
    }
    return {
      sent: result.sent,
      duplicate: false,
      error: result.error,
      statusCode: result.sent ? undefined : 502,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim email';
    if (messageDelivered) {
      console.error('[invoice-email] Email terkirim tetapi pembaruan database gagal:', message);
      return { sent: true, duplicate: false };
    }
    await prisma.invoiceReminderLog.update({
      where: { id: logId },
      data: { status: 'FAILED', errorMessage: message.slice(0, 2000) },
    });
    return { sent: false, duplicate: false, error: message, statusCode: 502 };
  }
}
