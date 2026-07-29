import crypto from 'crypto';
import { addDays } from 'date-fns';
import {
  getAppBaseUrl,
  sendMail,
} from '@/lib/email-verification';
import {
  emailButton,
  emailMuted,
  escapeHtml,
  wrapEmailHtml,
  wrapEmailText,
} from '@/lib/email-layout';
import { ADMIN_ROLE_LABELS, type AdminRole } from '@/lib/admin-permissions';

export const ADMIN_INVITATION_EXPIRY_DAYS = 7;

export function generateAdminInvitationToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function adminInvitationExpiry(from = new Date()) {
  return addDays(from, ADMIN_INVITATION_EXPIRY_DAYS);
}

export function buildAdminInvitationUrl(token: string, email: string) {
  const params = new URLSearchParams({
    adminInvite: token,
    email,
  });
  return `${getAppBaseUrl()}/register?${params.toString()}`;
}

export async function sendAdminInvitationEmail(options: {
  to: string;
  inviterName: string;
  role: AdminRole;
  token: string;
}) {
  const inviteUrl = buildAdminInvitationUrl(options.token, options.to);
  const roleLabel = ADMIN_ROLE_LABELS[options.role];
  const subject = `${options.inviterName} mengundang Anda menjadi Tim Admin AturCuan`;

  const html = wrapEmailHtml({
    title: subject,
    preheader: `Undangan Tim Admin sebagai ${roleLabel}`,
    bodyHtml: `
      <h1 style="font-size:20px;margin:0 0 12px;color:#111827;">Undangan Tim Admin</h1>
      <p style="margin:0 0 12px;">
        <strong>${escapeHtml(options.inviterName)}</strong> mengundang Anda bergabung
        sebagai <strong>${escapeHtml(roleLabel)}</strong> di AturCuan.
      </p>
      <p style="margin:0 0 12px;">
        Buat akun menggunakan email <strong>${escapeHtml(options.to)}</strong> melalui
        tombol berikut. Hak akses admin akan diberikan otomatis setelah pendaftaran.
      </p>
      ${emailButton(inviteUrl, 'Terima Undangan')}
      ${emailMuted(`Undangan berlaku ${ADMIN_INVITATION_EXPIRY_DAYS} hari dan hanya dapat digunakan satu kali.`)}
      ${emailMuted('Jika Anda tidak mengharapkan undangan ini, abaikan email ini.')}
      <p style="font-size:13px;word-break:break-all;color:#059669;">${escapeHtml(inviteUrl)}</p>
    `,
  });

  const text = wrapEmailText(
    [
      'Undangan Tim Admin AturCuan',
      '',
      `${options.inviterName} mengundang Anda sebagai ${roleLabel}.`,
      `Daftar menggunakan email ${options.to}:`,
      inviteUrl,
      '',
      `Undangan berlaku ${ADMIN_INVITATION_EXPIRY_DAYS} hari dan hanya dapat digunakan satu kali.`,
    ].join('\n')
  );

  return sendMail({
    to: options.to,
    subject,
    html,
    text,
  });
}
