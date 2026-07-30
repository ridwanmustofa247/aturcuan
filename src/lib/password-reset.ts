import crypto from 'crypto';
import { addMinutes } from 'date-fns';
// @ts-ignore
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';
import { sendMail } from './email-verification';
import {
  emailCodeBlock,
  emailMuted,
  escapeHtml,
  wrapEmailHtml,
  wrapEmailText,
} from './email-layout';
import { getPasswordPolicyError } from './password-policy';
import { hashAtRest, secretsMatch } from './security-tokens';
import { revokeAllUserSessions } from './session-revocation';

const RESET_CODE_EXPIRY_MINUTES = 15;

const GENERIC_RESET_MESSAGE =
  'Jika email terdaftar, kode verifikasi akan dikirim ke inbox Anda.';

export function generatePasswordResetCode() {
  return String(crypto.randomInt(100000, 1000000));
}

type PasswordCodePurpose = 'reset' | 'change' | 'set';

export async function sendPasswordResetEmail(
  email: string,
  name: string,
  code: string,
  purpose: PasswordCodePurpose = 'reset'
) {
  const labels =
    purpose === 'set'
      ? {
          subject: 'Kode buat password AturCuan',
          intro: 'Kami menerima permintaan membuat password untuk akun AturCuan Anda.',
          ignore: 'Jika Anda tidak meminta membuat password, abaikan email ini.',
          textVerb: 'buat',
        }
      : purpose === 'change'
        ? {
            subject: 'Kode ganti password AturCuan',
            intro: 'Kami menerima permintaan ganti password untuk akun AturCuan Anda.',
            ignore: 'Jika Anda tidak meminta ganti password, abaikan email ini.',
            textVerb: 'ganti',
          }
        : {
            subject: 'Kode reset password AturCuan',
            intro: 'Kami menerima permintaan reset password untuk akun AturCuan Anda.',
            ignore: 'Jika Anda tidak meminta reset password, abaikan email ini.',
            textVerb: 'reset',
          };

  const html = wrapEmailHtml({
    title: labels.subject,
    preheader: labels.intro,
    bodyHtml: `
      <h1 style="font-size:20px;margin:0 0 12px;color:#111827;">Halo ${escapeHtml(name)},</h1>
      <p style="margin:0 0 12px;">${escapeHtml(labels.intro)}</p>
      <p style="margin:0 0 4px;">Gunakan kode verifikasi berikut:</p>
      ${emailCodeBlock(code)}
      ${emailMuted(`Kode berlaku ${RESET_CODE_EXPIRY_MINUTES} menit.`)}
      ${emailMuted(labels.ignore)}
    `,
  });
  const text = wrapEmailText(
    `Halo ${name},\n\nKode ${labels.textVerb} password AturCuan Anda: ${code}\n\nKode berlaku ${RESET_CODE_EXPIRY_MINUTES} menit.\n${labels.ignore}`
  );

  const mailResult = await sendMail({ to: email, subject: labels.subject, html, text });
  if (!mailResult.sent) {
    console.warn(
      `[email] SMTP belum dikonfigurasi. Kode ${labels.textVerb} password tidak dikirim (OTP tidak di-log).`
    );
    return { sent: false };
  }

  return { sent: true };
}

export async function requestPasswordReset(email: string) {
  const normalizedEmail = email.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });

  if (!user) {
    return { message: GENERIC_RESET_MESSAGE };
  }

  const code = generatePasswordResetCode();
  const passwordResetExpires = addMinutes(new Date(), RESET_CODE_EXPIRY_MINUTES);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordResetCode: hashAtRest(code),
      passwordResetExpires,
    },
  });

  await sendPasswordResetEmail(
    user.email,
    user.name,
    code,
    user.password ? 'reset' : 'set'
  );

  return { message: GENERIC_RESET_MESSAGE };
}

export async function requestPasswordChangeForUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });

  if (!user) {
    throw new Error('User tidak ditemukan');
  }

  const code = generatePasswordResetCode();
  const passwordResetExpires = addMinutes(new Date(), RESET_CODE_EXPIRY_MINUTES);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordResetCode: hashAtRest(code),
      passwordResetExpires,
    },
  });

  const result = await sendPasswordResetEmail(
    user.email,
    user.name,
    code,
    user.password ? 'change' : 'set'
  );

  return {
    message: result.sent
      ? `Kode verifikasi telah dikirim ke ${user.email}`
      : 'SMTP belum dikonfigurasi. Kode tidak dikirim; hubungi administrator.',
    email: user.email,
    emailSent: result.sent,
    hasPassword: Boolean(user.password),
  };
}

export async function verifyPasswordResetCode(email: string, code: string) {
  const normalizedEmail = email.toLowerCase().trim();
  const normalizedCode = code.trim();

  if (!normalizedCode || normalizedCode.length !== 6) {
    throw new Error('Kode verifikasi harus 6 digit');
  }

  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!user) {
    throw new Error('Kode verifikasi tidak valid');
  }

  if (!secretsMatch(user.passwordResetCode, normalizedCode)) {
    throw new Error('Kode verifikasi tidak valid');
  }

  if (!user.passwordResetExpires || user.passwordResetExpires < new Date()) {
    throw new Error('Kode verifikasi sudah kedaluwarsa. Silakan minta kode baru.');
  }

  return { message: 'Kode verifikasi benar' };
}

export async function resetPasswordWithCode(
  email: string,
  code: string,
  newPassword: string
) {
  const normalizedEmail = email.toLowerCase().trim();
  const normalizedCode = code.trim();

  if (!normalizedCode || normalizedCode.length !== 6) {
    throw new Error('Kode verifikasi harus 6 digit');
  }

  const passwordError = getPasswordPolicyError(newPassword);
  if (passwordError) {
    throw new Error(passwordError);
  }

  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!user) {
    throw new Error('Kode verifikasi tidak valid');
  }

  if (!secretsMatch(user.passwordResetCode, normalizedCode)) {
    throw new Error('Kode verifikasi tidak valid');
  }

  if (!user.passwordResetExpires || user.passwordResetExpires < new Date()) {
    throw new Error('Kode verifikasi sudah kedaluwarsa. Silakan minta kode baru.');
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);
  const wasSettingPassword = !user.password;

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.user.updateMany({
      where: {
        id: user.id,
        passwordResetCode: user.passwordResetCode,
        passwordResetExpires: { gt: new Date() },
      },
      data: {
        password: hashedPassword,
        passwordResetCode: null,
        passwordResetExpires: null,
        emailVerified: user.emailVerified ?? new Date(),
      },
    });
    if (consumed.count !== 1) {
      throw new Error('Kode verifikasi tidak valid atau sudah digunakan');
    }
    await revokeAllUserSessions(tx, user.id);
  });

  return {
    message: wasSettingPassword
      ? 'Password berhasil dibuat. Silakan masuk.'
      : 'Password berhasil diubah. Silakan masuk.',
  };
}
