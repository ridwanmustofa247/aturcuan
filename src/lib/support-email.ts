import { emailButton, emailMuted, escapeHtml, wrapEmailHtml, wrapEmailText } from '@/lib/email-layout';
import { getAppBaseUrl, sendMail } from '@/lib/email-verification';
import { siteConfig } from '@/lib/site-config';
import { supportCategoryLabel, supportStatusLabel } from '@/lib/support';
import type { SupportTicketCategory, SupportTicketStatus } from '@prisma/client';

type TicketEmailData = {
  id: string;
  ticketNumber: string;
  subject: string;
  category: SupportTicketCategory;
  status: SupportTicketStatus;
  priority: string;
};

function supportLink(ticketId: string) {
  return `${getAppBaseUrl()}/support/${encodeURIComponent(ticketId)}`;
}

function adminSupportLink(ticketId: string) {
  return `${getAppBaseUrl()}/admin/support?ticket=${encodeURIComponent(ticketId)}`;
}

export async function notifySupportOfNewTicket(input: {
  ticket: TicketEmailData;
  customerName: string;
  customerEmail: string;
  companyName: string;
  message: string;
}) {
  const subject = `[${input.ticket.ticketNumber}] ${input.ticket.subject}`;
  const link = adminSupportLink(input.ticket.id);
  const bodyHtml = `
    <h1 style="font-size:20px;margin:0 0 12px;color:#111827;">Tiket support baru</h1>
    <p style="margin:0 0 12px;"><strong>${escapeHtml(input.ticket.ticketNumber)}</strong> · ${escapeHtml(supportCategoryLabel(input.ticket.category))}</p>
    <p style="margin:0 0 12px;">${escapeHtml(input.customerName)} (${escapeHtml(input.customerEmail)}) dari <strong>${escapeHtml(input.companyName)}</strong>.</p>
    <div style="white-space:pre-wrap;background:#f3f4f6;padding:14px 16px;border-radius:10px;margin:0 0 12px;">${escapeHtml(input.message)}</div>
    ${input.ticket.priority === 'BUSINESS' ? emailMuted('Prioritas Business') : ''}
    ${emailButton(link, 'Buka tiket di Admin Panel')}
  `;
  return sendMail({
    to: siteConfig.email,
    subject,
    html: wrapEmailHtml({ title: subject, preheader: 'Tiket support baru di AturCuan', bodyHtml }),
    text: wrapEmailText(`${subject}\n\n${input.customerName} · ${input.companyName}\n${input.message}\n\n${link}`),
  });
}

export async function notifySupportOfCustomerReply(input: {
  ticket: TicketEmailData;
  customerName: string;
  message: string;
  assignedEmail?: string | null;
}) {
  const subject = `[${input.ticket.ticketNumber}] Balasan pengguna: ${input.ticket.subject}`;
  const link = adminSupportLink(input.ticket.id);
  return sendMail({
    to: input.assignedEmail || siteConfig.email,
    subject,
    html: wrapEmailHtml({
      title: subject,
      preheader: 'Pengguna membalas tiket support',
      bodyHtml: `
        <h1 style="font-size:20px;margin:0 0 12px;color:#111827;">Balasan pengguna</h1>
        <p style="margin:0 0 12px;"><strong>${escapeHtml(input.customerName)}</strong> membalas ${escapeHtml(input.ticket.ticketNumber)}.</p>
        <div style="white-space:pre-wrap;background:#f3f4f6;padding:14px 16px;border-radius:10px;margin:0 0 12px;">${escapeHtml(input.message)}</div>
        ${emailButton(link, 'Buka tiket')}
      `,
    }),
    text: wrapEmailText(`${subject}\n\n${input.customerName}:\n${input.message}\n\n${link}`),
  });
}

export async function notifyCustomerOfSupportReply(input: {
  ticket: TicketEmailData;
  customerEmail: string;
  customerName: string;
  message?: string;
}) {
  const status = supportStatusLabel(input.ticket.status);
  const subject = `[${input.ticket.ticketNumber}] Balasan Tim AturCuan`;
  const link = supportLink(input.ticket.id);
  const messageHtml = input.message
    ? `<div style="white-space:pre-wrap;background:#f3f4f6;padding:14px 16px;border-radius:10px;margin:0 0 12px;">${escapeHtml(input.message)}</div>`
    : '';
  return sendMail({
    to: input.customerEmail,
    subject,
    html: wrapEmailHtml({
      title: subject,
      preheader: `Status tiket: ${status}`,
      bodyHtml: `
        <h1 style="font-size:20px;margin:0 0 12px;color:#111827;">Halo ${escapeHtml(input.customerName)},</h1>
        <p style="margin:0 0 12px;">Tim AturCuan memperbarui tiket <strong>${escapeHtml(input.ticket.ticketNumber)}</strong>.</p>
        ${messageHtml}
        ${emailMuted(`Status saat ini: ${status}`)}
        ${emailButton(link, 'Lihat dan balas tiket')}
      `,
    }),
    text: wrapEmailText(`${subject}\n\nStatus: ${status}\n${input.message || ''}\n\n${link}`),
  });
}

export function warnSupportEmailFailure(context: string, result: { sent: boolean; error?: string }) {
  if (!result.sent) {
    console.warn(`[support-email] ${context}: ${result.error || 'email tidak terkirim'}`);
  }
}

