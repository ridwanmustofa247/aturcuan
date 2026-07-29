import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { addHours } from 'date-fns';
import {
  emailButton,
  emailMuted,
  escapeHtml,
  wrapEmailHtml,
  wrapEmailText,
} from './email-layout';
import { prisma } from './prisma';
import { hashAtRest, secretsMatch } from './security-tokens';
import type { Prisma } from '@prisma/client';

const VERIFICATION_EXPIRY_HOURS = 24;

const GENERIC_RESEND_MESSAGE =
  'Jika email terdaftar dan belum diverifikasi, link verifikasi akan dikirim ke inbox Anda.';

export function generateVerificationToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function getAppBaseUrl() {
  return process.env.NEXTAUTH_URL || 'http://localhost:3000';
}

export function buildVerificationUrl(token: string) {
  return `${getAppBaseUrl()}/verify-email?token=${encodeURIComponent(token)}`;
}

function isSmtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getSmtpAuth() {
  return {
    user: (process.env.SMTP_USER || '').trim(),
    // Gmail app password often copied with spaces — strip them
    pass: (process.env.SMTP_PASS || '').replace(/\s+/g, ''),
  };
}

/** Resolve From so Gmail/SMTP auth user matches the envelope sender. */
function resolveFromAddress() {
  const authUser = getSmtpAuth().user;
  const configured = (process.env.SMTP_FROM || '').trim();
  const fallbackName = process.env.BUSINESS_NAME || 'AturCuan';

  if (!configured) {
    return authUser ? `${fallbackName} <${authUser}>` : `${fallbackName} <noreply@aturcuan.com>`;
  }

  // "Name <email@domain>" or bare email
  const match = configured.match(/^(.*?<)?\s*([^<>\s]+@[^<>\s>]+)\s*>?$/);
  const fromEmail = match?.[2]?.toLowerCase();
  const displayName =
    configured.includes('<')
      ? configured.slice(0, configured.indexOf('<')).trim().replace(/^"|"$/g, '') || fallbackName
      : fallbackName;

  if (!fromEmail || !authUser) return configured;

  // Resend / SES API keys use a non-email SMTP_USER (e.g. "resend") — keep SMTP_FROM as-is.
  if (!authUser.includes('@')) {
    return configured.includes('<') ? configured : `${displayName} <${fromEmail}>`;
  }

  const authDomain = authUser.split('@')[1]?.toLowerCase();
  const fromDomain = fromEmail.split('@')[1]?.toLowerCase();

  // Gmail (and most mailbox SMTP) reject From that doesn't match the authenticated mailbox
  if (
    authUser.toLowerCase() !== fromEmail &&
    (authDomain === 'gmail.com' || authDomain === 'googlemail.com' || fromDomain !== authDomain)
  ) {
    console.warn(
      `[email] SMTP_FROM (${fromEmail}) tidak cocok dengan SMTP_USER (${authUser}). Menggunakan SMTP_USER sebagai pengirim.`
    );
    return `${displayName} <${authUser}>`;
  }

  return configured.includes('<') ? configured : `${displayName} <${fromEmail}>`;
}

export async function getMailTransporter() {
  if (!isSmtpConfigured()) return null;

  const port = Number(process.env.SMTP_PORT || 587);
  const auth = getSmtpAuth();
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth,
  });
}

export async function sendMail(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}): Promise<{ sent: boolean; error?: string }> {
  const transporter = await getMailTransporter();
  if (!transporter) {
    return { sent: false, error: 'SMTP belum dikonfigurasi' };
  }

  const from = resolveFromAddress();
  const replyTo = options.replyTo || process.env.SMTP_REPLY_TO || getSmtpAuth().user;

  try {
    await transporter.sendMail({
      from,
      replyTo: replyTo || undefined,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
      headers: {
        'X-Entity-Ref-ID': crypto.randomBytes(8).toString('hex'),
      },
    });
    return { sent: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim email';
    console.error('[email] sendMail failed:', message);
    return { sent: false, error: message };
  }
}

export async function sendVerificationEmail(email: string, name: string, token: string) {
  const verifyUrl = buildVerificationUrl(token);
  const subject = 'Verifikasi email AturCuan Anda';
  const safeName = escapeHtml(name);
  const bodyHtml = `
      <h1 style="font-size:20px;margin:0 0 12px;color:#111827;">Halo ${safeName},</h1>
      <p style="margin:0 0 12px;">Terima kasih telah mendaftar di <strong>AturCuan</strong>.</p>
      <p style="margin:0 0 8px;">Silakan klik tombol di bawah untuk memverifikasi alamat email Anda:</p>
      ${emailButton(verifyUrl, 'Verifikasi Email')}
      ${emailMuted(`Link berlaku ${VERIFICATION_EXPIRY_HOURS} jam.`)}
      ${emailMuted('Jika tombol tidak berfungsi, salin link ini ke browser:')}
      <p style="font-size:13px;word-break:break-all;color:#059669;">${escapeHtml(verifyUrl)}</p>
  `;
  const html = wrapEmailHtml({
    title: subject,
    preheader: 'Konfirmasi alamat email Anda untuk mulai memakai AturCuan',
    bodyHtml,
  });
  const text = wrapEmailText(
    `Halo ${name},\n\nVerifikasi email AturCuan Anda dengan membuka link berikut:\n${verifyUrl}\n\nLink berlaku ${VERIFICATION_EXPIRY_HOURS} jam.`
  );

  const mailResult = await sendMail({ to: email, subject, html, text });
  if (!mailResult.sent) {
    console.warn('[email] SMTP belum dikonfigurasi. Link verifikasi:', verifyUrl);
    return { sent: false, devLink: verifyUrl };
  }

  return { sent: true };
}

export async function assignEmailVerificationToken(
  userId: string,
  client: Pick<Prisma.TransactionClient, 'user'> = prisma
) {
  const token = generateVerificationToken();
  const emailVerifyExpires = addHours(new Date(), VERIFICATION_EXPIRY_HOURS);

  await client.user.update({
    where: { id: userId },
    data: {
      emailVerifyToken: hashAtRest(token),
      emailVerifyExpires,
      emailVerified: null,
    },
  });

  return token;
}

export async function verifyEmailByToken(token: string) {
  const hashed = hashAtRest(token);
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ emailVerifyToken: hashed }, { emailVerifyToken: token }],
    },
  });

  if (!user || !secretsMatch(user.emailVerifyToken, token)) {
    throw new Error('Link verifikasi tidak valid atau sudah digunakan');
  }

  if (!user.emailVerifyExpires || user.emailVerifyExpires < new Date()) {
    throw new Error('Link verifikasi sudah kedaluwarsa. Silakan kirim ulang email verifikasi.');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: new Date(),
      emailVerifyToken: null,
      emailVerifyExpires: null,
    },
  });

  return user;
}

export async function resendVerificationEmail(email: string) {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });

  // Enumeration-resistant: always return the same success-shaped result.
  if (!user || !user.password || user.emailVerified) {
    return { message: GENERIC_RESEND_MESSAGE, emailSent: false };
  }

  const token = await assignEmailVerificationToken(user.id);
  const result = await sendVerificationEmail(user.email, user.name, token);
  return {
    message: GENERIC_RESEND_MESSAGE,
    emailSent: result.sent,
  };
}

export function isEmailVerified(user: { emailVerified: Date | null; password: string | null }) {
  if (!user.password) return true;
  return Boolean(user.emailVerified);
}
