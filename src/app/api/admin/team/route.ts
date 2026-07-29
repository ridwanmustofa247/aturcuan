import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import {
  ADMIN_ROLE_DESCRIPTIONS,
  ADMIN_ROLE_LABELS,
  ADMIN_ROLES,
  isAdminRole,
  resolveAdminRole,
} from '@/lib/admin-permissions';
import { prisma } from '@/lib/prisma';

function serializeTeamMember(user: {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  isSuperAdmin: boolean;
  adminRole: string | null;
  adminAccessEnabled: boolean;
  twoFactorEnabled: boolean;
  emailVerified: Date | null;
  createdAt: Date;
}) {
  const role = resolveAdminRole(user);
  const storedRole = isAdminRole(user.adminRole) ? user.adminRole : role;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatar: user.avatar,
    role: storedRole,
    roleLabel: storedRole ? ADMIN_ROLE_LABELS[storedRole] : 'Tanpa role',
    enabled: Boolean(role),
    twoFactorEnabled: user.twoFactorEnabled,
    emailVerified: Boolean(user.emailVerified),
    createdAt: user.createdAt,
  };
}

const teamMemberSelect = {
  id: true,
  name: true,
  email: true,
  avatar: true,
  isSuperAdmin: true,
  adminRole: true,
  adminAccessEnabled: true,
  twoFactorEnabled: true,
  emailVerified: true,
  createdAt: true,
} as const;

export async function GET() {
  try {
    const auth = await requireAdminPermission('admin_team.manage');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const [users, invitations] = await Promise.all([
      prisma.user.findMany({
        where: {
          OR: [{ adminRole: { not: null } }, { isSuperAdmin: true }],
        },
        select: teamMemberSelect,
        orderBy: [{ adminAccessEnabled: 'desc' }, { name: 'asc' }],
      }),
      prisma.adminTeamInvitation.findMany({
        where: {
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        select: {
          id: true,
          email: true,
          role: true,
          expiresAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return NextResponse.json({
      items: users.map(serializeTeamMember),
      invitations: invitations.map((invitation) => ({
        ...invitation,
        roleLabel: ADMIN_ROLE_LABELS[invitation.role],
      })),
      roles: ADMIN_ROLES.map((role) => ({
        value: role,
        label: ADMIN_ROLE_LABELS[role],
        description: ADMIN_ROLE_DESCRIPTIONS[role],
      })),
      currentUserId: auth.userId,
    });
  } catch (error) {
    console.error('GET /api/admin/team', error);
    return NextResponse.json(
      { error: 'Gagal memuat tim admin', code: 'ADMIN_TEAM_FAILED' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAdminPermission('admin_team.manage', {
      requireTwoFactor: true,
    });
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const body = (await req.json().catch(() => null)) as {
      email?: string;
      role?: string;
      confirmed?: boolean;
    } | null;
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = body?.role;
    if (!email || !email.includes('@') || !isAdminRole(role) || !body?.confirmed) {
      return NextResponse.json(
        {
          error: 'Email, role, dan konfirmasi wajib diisi',
          code: 'INVALID_ADMIN_TEAM_INPUT',
        },
        { status: 400 }
      );
    }

    const target = await prisma.user.findUnique({
      where: { email },
      select: teamMemberSelect,
    });
    if (!target) {
      return NextResponse.json(
        {
          error: 'Akun belum terdaftar. Minta karyawan membuat akun AturCuan terlebih dahulu.',
          code: 'USER_NOT_FOUND',
        },
        { status: 404 }
      );
    }
    if (target.id === auth.userId) {
      return NextResponse.json(
        { error: 'Anda tidak dapat mengubah role sendiri', code: 'SELF_ROLE_CHANGE' },
        { status: 409 }
      );
    }
    if (
      target.adminAccessEnabled &&
      target.adminRole === role
    ) {
      return NextResponse.json(
        { error: 'User sudah memiliki role tersebut', code: 'ADMIN_ROLE_UNCHANGED' },
        { status: 409 }
      );
    }

    const previousRole = resolveAdminRole(target);
    const saved = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          adminRole: role,
          adminAccessEnabled: true,
          isSuperAdmin: role === 'OWNER',
        },
        select: teamMemberSelect,
      });
      const revokedAt = new Date();
      await Promise.all([
        tx.deviceSession.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt },
        }),
        tx.mobileAuthSession.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt },
        }),
      ]);
      await writeAdminAuditLog(tx, auth.actor!, {
        action: previousRole ? 'ADMIN_ROLE_UPDATED' : 'ADMIN_ACCESS_GRANTED',
        targetType: 'ADMIN_ACCESS',
        targetId: target.id,
        summary: previousRole
          ? `Mengubah role admin ${target.email}`
          : `Memberikan akses admin kepada ${target.email}`,
        changes: {
          before: {
            role: previousRole,
            enabled: Boolean(previousRole),
          },
          after: { role, enabled: true },
        },
      });
      return user;
    });

    return NextResponse.json(serializeTeamMember(saved), {
      status: previousRole ? 200 : 201,
    });
  } catch (error) {
    console.error('POST /api/admin/team', error);
    return NextResponse.json(
      { error: 'Gagal memberikan akses admin', code: 'ADMIN_ACCESS_GRANT_FAILED' },
      { status: 500 }
    );
  }
}
