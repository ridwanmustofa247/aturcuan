import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { bootstrapNewAccount, type AccountType } from '@/lib/bootstrap-company';
import {
  assignEmailVerificationToken,
  sendVerificationEmail,
} from '@/lib/email-verification';
// @ts-ignore
import bcrypt from 'bcryptjs';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const accountType = body.accountType as AccountType;

    if (!name || !email || !password) {
      return NextResponse.json({ error: 'Semua field wajib diisi' }, { status: 400 });
    }

    if (accountType !== 'INDIVIDUAL' && accountType !== 'BUSINESS') {
      return NextResponse.json({ error: 'Pilih tipe akun individu atau perusahaan' }, { status: 400 });
    }

    if (accountType === 'BUSINESS' && (!companyName || companyName.length < 2)) {
      return NextResponse.json({ error: 'Nama perusahaan wajib diisi' }, { status: 400 });
    }

    if (accountType === 'BUSINESS') {
      return NextResponse.json(
        {
          error: 'Tipe akun bisnis hanya tersedia di plan Pro. Daftar sebagai individu dulu, lalu upgrade.',
          code: 'FEATURE_LOCKED',
          upgradePlan: 'PRO',
        },
        { status: 403 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json({ error: 'Password minimal 8 karakter' }, { status: 400 });
    }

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
      companyName,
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
