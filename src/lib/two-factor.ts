import crypto from 'crypto';
import { addMinutes } from 'date-fns';
import { NextResponse } from 'next/server';
import { prisma } from './prisma';
import { sendMail } from './email-verification';
import {
  emailCodeBlock,
  emailMuted,
  escapeHtml,
  wrapEmailHtml,
  wrapEmailText,
} from './email-layout';
import {
  TWO_FACTOR_CODE_EXPIRY_MINUTES,
  SENSITIVE_GRANT_MINUTES,
  TWO_FACTOR_SENSITIVE_REQUIRED,
} from './two-factor-constants';
import { hashAtRest, secretsMatch } from './security-tokens';

export {
  TWO_FACTOR_CODE_EXPIRY_MINUTES,
  SENSITIVE_GRANT_MINUTES,
  TWO_FACTOR_SENSITIVE_REQUIRED,
  TWO_FACTOR_REQUIRED,
} from './two-factor-constants';

export type TwoFactorPurpose = 'login' | 'enable' | 'disable' | 'sensitive';

export function generateTwoFactorCode() {
  return String(crypto.randomInt(100000, 1000000));
}

export function getSensitiveUntilISO(from = new Date()) {
  return addMinutes(from, SENSITIVE_GRANT_MINUTES).toISOString();
}

export function hasValidSensitiveGrant(sensitiveUntil?: string | null) {
  if (!sensitiveUntil) return false;
  const until = new Date(sensitiveUntil);
  return !Number.isNaN(until.getTime()) && until > new Date();
}

const PURPOSE_COPY: Record<
  TwoFactorPurpose,
  { subject: string; intro: string; ignore: string; textVerb: string }
> = {
  login: {
    subject: 'Kode login AturCuan',
    intro: 'Gunakan kode berikut untuk menyelesaikan login ke AturCuan.',
    ignore: 'Jika Anda tidak sedang login, abaikan email ini.',
    textVerb: 'login',
  },
  enable: {
    subject: 'Kode aktifkan 2FA AturCuan',
    intro: 'Gunakan kode berikut untuk mengaktifkan autentikasi 2 langkah.',
    ignore: 'Jika Anda tidak meminta mengaktifkan 2FA, abaikan email ini.',
    textVerb: 'aktifkan 2FA',
  },
  disable: {
    subject: 'Kode nonaktifkan 2FA AturCuan',
    intro: 'Gunakan kode berikut untuk menonaktifkan autentikasi 2 langkah.',
    ignore: 'Jika Anda tidak meminta menonaktifkan 2FA, abaikan email ini.',
    textVerb: 'nonaktifkan 2FA',
  },
  sensitive: {
    subject: 'Kode konfirmasi AturCuan',
    intro: 'Gunakan kode berikut untuk mengonfirmasi aksi penting di AturCuan.',
    ignore: 'Jika Anda tidak meminta konfirmasi ini, abaikan email ini.',
    textVerb: 'konfirmasi',
  },
};

export async function sendTwoFactorEmail(
  email: string,
  name: string,
  code: string,
  purpose: TwoFactorPurpose
) {
  const labels = PURPOSE_COPY[purpose];
  const html = wrapEmailHtml({
    title: labels.subject,
    preheader: labels.intro,
    bodyHtml: `
      <h1 style="font-size:20px;margin:0 0 12px;color:#111827;">Halo ${escapeHtml(name)},</h1>
      <p style="margin:0 0 8px;">${escapeHtml(labels.intro)}</p>
      ${emailCodeBlock(code)}
      ${emailMuted(`Kode berlaku ${TWO_FACTOR_CODE_EXPIRY_MINUTES} menit.`)}
      ${emailMuted(labels.ignore)}
    `,
  });
  const text = wrapEmailText(
    `Halo ${name},\n\nKode ${labels.textVerb} AturCuan Anda: ${code}\n\nKode berlaku ${TWO_FACTOR_CODE_EXPIRY_MINUTES} menit.\n${labels.ignore}`
  );

  const mailResult = await sendMail({ to: email, subject: labels.subject, html, text });
  if (!mailResult.sent) {
    console.warn(
      `[email] SMTP belum dikonfigurasi. Kode ${labels.textVerb} tidak dikirim (OTP tidak di-log).`
    );
    return { sent: false };
  }

  return { sent: true };
}

export async function issueTwoFactorCode(userId: string, purpose: TwoFactorPurpose) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new Error('User tidak ditemukan');
  }

  const code = generateTwoFactorCode();
  const twoFactorExpires = addMinutes(new Date(), TWO_FACTOR_CODE_EXPIRY_MINUTES);

  await prisma.user.update({
    where: { id: user.id },
    data: { twoFactorCode: hashAtRest(code), twoFactorExpires },
  });

  const result = await sendTwoFactorEmail(user.email, user.name, code, purpose);

  return {
    message: result.sent
      ? `Kode verifikasi telah dikirim ke ${user.email}`
      : 'SMTP belum dikonfigurasi. Kode tidak dikirim; hubungi administrator.',
    email: user.email,
    emailSent: result.sent,
  };
}

export async function issueTwoFactorCodeByEmail(email: string, purpose: TwoFactorPurpose) {
  const normalizedEmail = email.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!user) {
    throw new Error('User tidak ditemukan');
  }
  return issueTwoFactorCode(user.id, purpose);
}

export async function verifyTwoFactorCode(userIdOrEmail: string, code: string) {
  const normalizedCode = code.trim();
  if (!normalizedCode || normalizedCode.length !== 6) {
    throw new Error('Kode verifikasi harus 6 digit');
  }

  const user = userIdOrEmail.includes('@')
    ? await prisma.user.findUnique({ where: { email: userIdOrEmail.toLowerCase().trim() } })
    : await prisma.user.findUnique({ where: { id: userIdOrEmail } });

  if (!user) {
    throw new Error('Kode verifikasi tidak valid');
  }

  if (!secretsMatch(user.twoFactorCode, normalizedCode)) {
    throw new Error('Kode verifikasi tidak valid');
  }

  if (!user.twoFactorExpires || user.twoFactorExpires < new Date()) {
    throw new Error('Kode verifikasi sudah kedaluwarsa. Silakan minta kode baru.');
  }

  const consumed = await prisma.user.updateMany({
    where: {
      id: user.id,
      twoFactorCode: user.twoFactorCode,
      twoFactorExpires: { gt: new Date() },
    },
    data: { twoFactorCode: null, twoFactorExpires: null },
  });
  if (consumed.count !== 1) {
    throw new Error('Kode verifikasi tidak valid atau sudah digunakan');
  }

  return { userId: user.id, email: user.email };
}

export async function setTwoFactorEnabled(userId: string, enabled: boolean) {
  return prisma.user.update({
    where: { id: userId },
    data: {
      twoFactorEnabled: enabled,
      twoFactorCode: null,
      twoFactorExpires: null,
      twoFactorSensitiveUntil: enabled ? addMinutes(new Date(), SENSITIVE_GRANT_MINUTES) : null,
    },
    select: { id: true, email: true, twoFactorEnabled: true },
  });
}

export async function grantSensitiveAccess(userId: string) {
  const until = addMinutes(new Date(), SENSITIVE_GRANT_MINUTES);
  await prisma.user.update({
    where: { id: userId },
    data: { twoFactorSensitiveUntil: until },
  });
  return until.toISOString();
}

/**
 * Load twoFactorEnabled from DB and check DB-backed sensitive grant only.
 */
export async function requireSensitiveAccessForUser(
  userId: string
): Promise<NextResponse | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true, twoFactorSensitiveUntil: true },
  });

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!user.twoFactorEnabled) {
    return null;
  }

  if (
    user.twoFactorSensitiveUntil &&
    hasValidSensitiveGrant(user.twoFactorSensitiveUntil.toISOString())
  ) {
    return null;
  }

  return NextResponse.json(
    {
      error: 'Konfirmasi autentikasi 2 langkah diperlukan untuk aksi ini',
      code: TWO_FACTOR_SENSITIVE_REQUIRED,
    },
    { status: 403 }
  );
}

/** Mark login/Google OTP as completed for this user (server-side only). */
export async function markTwoFactorVerified(userId: string) {
  await prisma.user.update({
    where: { id: userId },
    data: { twoFactorVerifiedAt: new Date() },
  });
}
