import { NextResponse } from 'next/server';
import { adminAuthErrorBody, requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import {
  adminInvitationExpiry,
  generateAdminInvitationToken,
  sendAdminInvitationEmail,
} from '@/lib/admin-invitations';
import { isAdminRole } from '@/lib/admin-permissions';
import { prisma } from '@/lib/prisma';
import { enforceRateLimitsAsync, RATE_LIMITS } from '@/lib/rate-limit';
import { hashAtRest } from '@/lib/security-tokens';

export async function POST(req: Request) {
  try {
    const auth = await requireAdminPermission('admin_team.manage', {
      requireTwoFactor: true,
    });
    if (auth.error || !auth.actor || !auth.userId) {
      return NextResponse.json(adminAuthErrorBody(auth), { status: auth.status });
    }

    const body = (await req.json().catch(() => null)) as {
      email?: string;
      role?: string;
      confirmed?: boolean;
    } | null;
    const email =
      typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = body?.role;
    if (!email || !email.includes('@') || !isAdminRole(role) || !body?.confirmed) {
      return NextResponse.json(
        {
          error: 'Email, role, dan konfirmasi wajib diisi',
          code: 'INVALID_ADMIN_INVITATION',
        },
        { status: 400 }
      );
    }

    const limited = await enforceRateLimitsAsync(
      [`admin:${auth.userId}`, `admin-invite:${email}`],
      RATE_LIMITS.otpSend,
      'Terlalu banyak undangan dikirim. Coba lagi beberapa saat.'
    );
    if (limited) return limited;

    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      return NextResponse.json(
        {
          error: 'Email sudah terdaftar. Tambahkan langsung sebagai anggota Tim Admin.',
          code: 'USER_ALREADY_REGISTERED',
        },
        { status: 409 }
      );
    }

    const token = generateAdminInvitationToken();
    const tokenHash = hashAtRest(token);
    const expiresAt = adminInvitationExpiry();
    const inviterName = auth.session?.user?.name || auth.email || 'Owner AturCuan';
    const mailResult = await sendAdminInvitationEmail({
      to: email,
      inviterName,
      role,
      token,
    });

    if (!mailResult.sent) {
      return NextResponse.json(
        {
          error:
            'Undangan belum dapat dikirim. Periksa konfigurasi email SMTP lalu coba kembali.',
          code: 'ADMIN_INVITATION_EMAIL_FAILED',
        },
        { status: 503 }
      );
    }

    const invitation = await prisma.$transaction(async (tx) => {
      const revokedAt = new Date();
      await tx.adminTeamInvitation.updateMany({
        where: {
          email,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt },
      });

      const created = await tx.adminTeamInvitation.create({
        data: {
          email,
          role,
          tokenHash,
          invitedById: auth.userId!,
          invitedByEmailSnapshot: auth.email!,
          expiresAt,
        },
      });

      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'ADMIN_INVITATION_SENT',
        targetType: 'ADMIN_INVITATION',
        targetId: created.id,
        summary: `Mengirim undangan Tim Admin ke ${email}`,
        changes: {
          email,
          role,
          expiresAt,
        },
      });

      return created;
    });

    return NextResponse.json(
      {
        invitation: {
          id: invitation.id,
          email: invitation.email,
          role: invitation.role,
          expiresAt: invitation.expiresAt,
          createdAt: invitation.createdAt,
        },
        message: `Undangan berhasil dikirim ke ${email}.`,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('POST /api/admin/team/invitations', error);
    return NextResponse.json(
      {
        error: 'Gagal mengirim undangan Tim Admin',
        code: 'ADMIN_INVITATION_FAILED',
      },
      { status: 500 }
    );
  }
}
