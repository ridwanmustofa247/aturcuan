import crypto from 'crypto';
import nodemailer from 'nodemailer';
import { addHours } from 'date-fns';
import { prisma } from './prisma';

const VERIFICATION_EXPIRY_HOURS = 24;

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

export async function getMailTransporter() {
  if (!isSmtpConfigured()) return null;

  const port = Number(process.env.SMTP_PORT || 587);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
}

export async function sendMail(options: {
  to: string;
  subject: string;
  html: string;
  text: string;
}) {
  const from = process.env.SMTP_FROM || 'AturCuan <noreply@aturcuan.com>';
  const transporter = await getMailTransporter();
  if (!transporter) {
    return { sent: false };
  }

  await transporter.sendMail({
    from,
    to: options.to,
    subject: options.subject,
    html: options.html,
    text: options.text,
  });

  return { sent: true };
}

export async function sendVerificationEmail(email: string, name: string, token: string) {
  const verifyUrl = buildVerificationUrl(token);
  const subject = 'Verifikasi email AturCuan Anda';
  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
      <h2 style="margin-bottom: 8px;">Halo ${name},</h2>
      <p>Terima kasih telah mendaftar di <strong>AturCuan</strong>.</p>
      <p>Silakan klik tombol di bawah untuk memverifikasi alamat email Anda:</p>
      <p style="margin: 24px 0;">
        <a href="${verifyUrl}" style="display: inline-block; background: #10b981; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
          Verifikasi Email
        </a>
      </p>
      <p style="font-size: 14px; color: #6b7280;">Link berlaku ${VERIFICATION_EXPIRY_HOURS} jam.</p>
      <p style="font-size: 14px; color: #6b7280;">Jika tombol tidak berfungsi, salin link ini ke browser:</p>
      <p style="font-size: 14px; word-break: break-all;">${verifyUrl}</p>
    </div>
  `;
  const text = `Halo ${name},\n\nVerifikasi email AturCuan Anda dengan membuka link berikut:\n${verifyUrl}\n\nLink berlaku ${VERIFICATION_EXPIRY_HOURS} jam.`;

  const mailResult = await sendMail({ to: email, subject, html, text });
  if (!mailResult.sent) {
    console.warn('[email] SMTP belum dikonfigurasi. Link verifikasi:', verifyUrl);
    return { sent: false, devLink: verifyUrl };
  }

  return { sent: true };
}

export async function assignEmailVerificationToken(userId: string) {
  const token = generateVerificationToken();
  const emailVerifyExpires = addHours(new Date(), VERIFICATION_EXPIRY_HOURS);

  await prisma.user.update({
    where: { id: userId },
    data: {
      emailVerifyToken: token,
      emailVerifyExpires,
      emailVerified: null,
    },
  });

  return token;
}

export async function verifyEmailByToken(token: string) {
  const user = await prisma.user.findFirst({
    where: { emailVerifyToken: token },
  });

  if (!user) {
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
  if (!user) {
    throw new Error('Email tidak ditemukan');
  }

  if (!user.password) {
    throw new Error('Akun ini menggunakan Google. Tidak perlu verifikasi email.');
  }

  if (user.emailVerified) {
    throw new Error('Email sudah diverifikasi. Silakan masuk.');
  }

  const token = await assignEmailVerificationToken(user.id);
  const result = await sendVerificationEmail(user.email, user.name, token);
  return { email: user.email, ...result };
}

export function isEmailVerified(user: { emailVerified: Date | null; password: string | null }) {
  if (!user.password) return true;
  return Boolean(user.emailVerified);
}
