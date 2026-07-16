import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { bootstrapNewAccount, type AccountType } from '@/lib/bootstrap-company';
import {
  assignEmailVerificationToken,
  sendVerificationEmail,
} from '@/lib/email-verification';
import { getPasswordPolicyError } from '@/lib/password-policy';
import { enforceRateLimits, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';
// @ts-ignore
import bcrypt from 'bcryptjs';

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limited = enforceRateLimits([`ip:${ip}`], RATE_LIMITS.register);
    if (limited) return limited;

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
    const accountType: AccountType = 'INDIVIDUAL';

    if (!name || !email || !password || !confirmPassword) {
      return NextResponse.json({ error: 'Semua field wajib diisi' }, { status: 400 });
    }

    if (password !== confirmPassword) {
      return NextResponse.json({ error: 'Konfirmasi password tidak cocok' }, { status: 400 });
    }

    const passwordError = getPasswordPolicyError(password);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    const emailLimited = enforceRateLimits([`email:${email}`], RATE_LIMITS.register);
    if (emailLimited) return emailLimited;

    const existingUser = await prisma.user.findUnique({ where: { email } });

    if (existingUser) {
      if (existingUser.password && !existingUser.emailVerified) {
        return NextResponse.json(
          {
            error: 'Email sudah terdaftar tetapi belum diverifikasi',
            requiresVerification: true,
            email,
          },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: 'Email sudah terdaftar' }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await bootstrapNewAccount({
      name,
      email,
      companyName: '',
      accountType,
      password: hashedPassword,
    });

    const token = await assignEmailVerificationToken(user.id);
    const mailResult = await sendVerificationEmail(user.email, user.name, token);

    return NextResponse.json(
      {
        message: 'Registrasi berhasil. Silakan verifikasi email Anda.',
        requiresVerification: true,
        email: user.email,
        emailSent: mailResult.sent,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Registration error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan saat registrasi' }, { status: 500 });
  }
}
