import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  bootstrapNewAccount,
  companyNameForAccountType,
  createCompanyWorkspace,
  type AccountType,
} from '@/lib/bootstrap-company';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import {
  assignEmailVerificationToken,
  sendVerificationEmail,
} from '@/lib/email-verification';
import { getPasswordPolicyError } from '@/lib/password-policy';
import { enforceRateLimitsAsync, getClientIp, RATE_LIMITS } from '@/lib/rate-limit';
import { hashAtRest } from '@/lib/security-tokens';
import bcrypt from 'bcryptjs';

const INVALID_ADMIN_INVITATION = 'INVALID_ADMIN_INVITATION';

class InvalidAdminInvitationError extends Error {
  constructor() {
    super(INVALID_ADMIN_INVITATION);
  }
}

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const limited = await enforceRateLimitsAsync([`ip:${ip}`], RATE_LIMITS.register);
    if (limited) return limited;

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';
    const adminInviteToken =
      typeof body.adminInviteToken === 'string' ? body.adminInviteToken.trim() : '';
    const accountType: AccountType = 'INDIVIDUAL';

    if (!name || !email || !password || !confirmPassword) {
      return NextResponse.json({ error: 'Semua field wajib diisi' }, { status: 400 });
    }
    if (name.length > 120 || email.length > 254) {
      return NextResponse.json({ error: 'Nama atau email terlalu panjang' }, { status: 400 });
    }

    if (password !== confirmPassword) {
      return NextResponse.json({ error: 'Konfirmasi password tidak cocok' }, { status: 400 });
    }

    const passwordError = getPasswordPolicyError(password);
    if (passwordError) {
      return NextResponse.json({ error: passwordError }, { status: 400 });
    }

    const emailLimited = await enforceRateLimitsAsync([`email:${email}`], RATE_LIMITS.register);
    if (emailLimited) return emailLimited;

    const invitation = adminInviteToken
      ? await prisma.adminTeamInvitation.findFirst({
          where: {
            tokenHash: hashAtRest(adminInviteToken),
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: {
            id: true,
            email: true,
            role: true,
            invitedById: true,
            invitedByEmailSnapshot: true,
          },
        })
      : null;

    if (adminInviteToken && (!invitation || invitation.email !== email)) {
      return NextResponse.json(
        {
          error:
            'Undangan Tim Admin tidak valid, sudah digunakan, atau telah kedaluwarsa.',
          code: INVALID_ADMIN_INVITATION,
        },
        { status: 400 }
      );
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

    const user = invitation
      ? await prisma.$transaction(
          async (tx) => {
            const freshInvitation = await tx.adminTeamInvitation.findFirst({
              where: {
                id: invitation.id,
                tokenHash: hashAtRest(adminInviteToken),
                email,
                acceptedAt: null,
                revokedAt: null,
                expiresAt: { gt: new Date() },
              },
            });
            if (!freshInvitation) throw new InvalidAdminInvitationError();

            const createdUser = await tx.user.create({
              data: {
                name,
                email,
                password: hashedPassword,
                adminRole: freshInvitation.role,
                adminAccessEnabled: true,
                isSuperAdmin: freshInvitation.role === 'OWNER',
              },
            });

            await createCompanyWorkspace(tx, createdUser.id, {
              companyName: companyNameForAccountType(accountType, name, ''),
              accountType,
            });

            const accepted = await tx.adminTeamInvitation.updateMany({
              where: {
                id: freshInvitation.id,
                acceptedAt: null,
                revokedAt: null,
                expiresAt: { gt: new Date() },
              },
              data: {
                acceptedAt: new Date(),
                acceptedById: createdUser.id,
              },
            });
            if (accepted.count !== 1) throw new InvalidAdminInvitationError();

            await writeAdminAuditLog(
              tx,
              {
                userId: freshInvitation.invitedById,
                email: freshInvitation.invitedByEmailSnapshot,
              },
              {
                action: 'ADMIN_INVITATION_ACCEPTED',
                targetType: 'ADMIN_ACCESS',
                targetId: createdUser.id,
                summary: `${email} menerima undangan Tim Admin`,
                changes: {
                  invitationId: freshInvitation.id,
                  email,
                  role: freshInvitation.role,
                  enabled: true,
                },
              }
            );

            return createdUser;
          },
          { isolationLevel: 'Serializable' }
        )
      : await bootstrapNewAccount({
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
        message: invitation
          ? 'Registrasi dan undangan Tim Admin berhasil. Silakan verifikasi email Anda.'
          : 'Registrasi berhasil. Silakan verifikasi email Anda.',
        requiresVerification: true,
        email: user.email,
        emailSent: mailResult.sent,
        adminInvitationAccepted: Boolean(invitation),
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof InvalidAdminInvitationError) {
      return NextResponse.json(
        {
          error:
            'Undangan Tim Admin tidak valid, sudah digunakan, atau telah kedaluwarsa.',
          code: INVALID_ADMIN_INVITATION,
        },
        { status: 400 }
      );
    }
    console.error('Registration error:', error);
    return NextResponse.json({ error: 'Terjadi kesalahan saat registrasi' }, { status: 500 });
  }
}
