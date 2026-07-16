import { NextResponse } from 'next/server';
import {
  completeUserOnboarding,
  findUserWithMembership,
  mapUserToSession,
  type AccountType,
} from '@/lib/bootstrap-company';
import { requireCompanyOwnershipLimit, subscriptionError } from '@/lib/subscription/enforce';
import { requireSession } from '@/lib/api-auth';

export async function GET() {
  try {
    const authResult = await requireSession();
    if (!authResult.ok) return authResult.response;
    const { email } = authResult.auth;

    const user = await findUserWithMembership(email);
    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    const sessionUser = mapUserToSession(user);
    return NextResponse.json({
      needsOnboarding: !sessionUser.companyId,
      user: sessionUser,
    });
  } catch (error) {
    console.error('GET /api/auth/onboarding', error);
    return NextResponse.json({ error: 'Gagal memuat status onboarding' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireSession();
    if (!authResult.ok) return authResult.response;
    const { userId, email } = authResult.auth;

    const body = await req.json();

    const accountType = body.accountType as AccountType;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const companyName = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const address = typeof body.address === 'string' ? body.address.trim() : '';

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Nama minimal 2 karakter' }, { status: 400 });
    }

    if (accountType !== 'INDIVIDUAL' && accountType !== 'BUSINESS') {
      return NextResponse.json({ error: 'Tipe akun tidak valid' }, { status: 400 });
    }

    if (accountType === 'BUSINESS' && (!companyName || companyName.length < 2)) {
      return NextResponse.json({ error: 'Nama perusahaan wajib diisi' }, { status: 400 });
    }

    const existingUser = await findUserWithMembership(email);
    if (!existingUser?.members.length) {
      const companyLimitViolation = await requireCompanyOwnershipLimit(userId);
      if (companyLimitViolation) return subscriptionError(companyLimitViolation);

      if (accountType === 'BUSINESS') {
        return subscriptionError({
          code: 'FEATURE_LOCKED',
          message: 'Tipe akun bisnis hanya tersedia di plan Pro ke atas. Mulai dengan akun individu atau upgrade setelah mendaftar.',
          upgradePlan: 'PRO',
        });
      }
    }

    const user = await completeUserOnboarding(userId, {
      name,
      accountType,
      companyName,
      phone,
      address,
    });

    const sessionUser = mapUserToSession(user);

    return NextResponse.json({
      message: 'Onboarding berhasil',
      user: sessionUser,
    });
  } catch (error: any) {
    console.error('Onboarding error:', error);
    return NextResponse.json(
      { error: error?.message || 'Gagal menyelesaikan pendaftaran' },
      { status: 400 }
    );
  }
}
