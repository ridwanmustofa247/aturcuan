import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  adminRoleHasPermission,
  permissionsForAdminRole,
  resolveAdminRole,
  type AdminPermission,
} from '@/lib/admin-permissions';
import {
  TWO_FACTOR_SENSITIVE_REQUIRED,
  TWO_FACTOR_SENSITIVE_REQUIRED_MESSAGE,
} from '@/lib/two-factor-constants';
import { hasSensitiveAccessForSession } from '@/lib/two-factor';

export function adminAuthErrorBody(auth: {
  error: string | null;
  status: number;
}) {
  return {
    error: auth.error,
    ...(auth.status === 403 &&
    auth.error === TWO_FACTOR_SENSITIVE_REQUIRED_MESSAGE
      ? { code: TWO_FACTOR_SENSITIVE_REQUIRED }
      : {}),
  };
}

export function getSuperAdminEmails(): string[] {
  return (process.env.SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Bootstrap-only: promote configured users that do not yet have an explicit
 * admin role. Access disabled from Tim Admin remains disabled.
 */
export async function ensureSuperAdminFlag(userId: string, email: string) {
  const emails = getSuperAdminEmails();
  if (!emails.includes(email.toLowerCase())) return;

  await prisma.user.updateMany({
    where: { id: userId, adminRole: null },
    data: {
      isSuperAdmin: true,
      adminRole: 'OWNER',
      adminAccessEnabled: true,
    },
  });
}

export async function requireAdminPermission(
  permission?: AdminPermission,
  options: { requireTwoFactor?: boolean } = {}
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return {
      error: 'Unauthorized',
      status: 401 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
    };
  }

  const userId = (session.user as { id?: string }).id;
  const email = session.user.email;

  if (!userId && !email) {
    return {
      error: 'Unauthorized',
      status: 401 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
    };
  }

  const dbUser = await prisma.user.findFirst({
    where: userId ? { id: userId } : { email: email || undefined },
    select: {
      id: true,
      email: true,
      isSuperAdmin: true,
      adminRole: true,
      adminAccessEnabled: true,
      twoFactorEnabled: true,
      twoFactorVerifiedAt: true,
      authVersion: true,
    },
  });

  const adminRole = dbUser ? resolveAdminRole(dbUser) : null;
  const sessionAuthVersion = (session.user as { authVersion?: number }).authVersion;
  const sessionTwoFactorVerified =
    (session.user as { twoFactorVerified?: boolean }).twoFactorVerified === true;
  if (
    !dbUser ||
    ((session as { error?: string }).error === 'SessionRevoked' ||
      (session as { error?: string }).error === 'DeviceSessionRevoked') ||
    typeof sessionAuthVersion !== 'number' ||
    sessionAuthVersion !== dbUser.authVersion
  ) {
    return {
      error: 'Sesi telah dicabut. Silakan masuk kembali.',
      status: 401 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
      adminRole: null,
      permissions: [],
    };
  }
  if (!dbUser || !adminRole) {
    return {
      error: 'Forbidden',
      status: 403 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
      adminRole: null,
      permissions: [],
    };
  }

  if (permission && !adminRoleHasPermission(adminRole, permission)) {
    return {
      error: 'Anda tidak memiliki izin untuk tindakan ini',
      status: 403 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
      adminRole: null,
      permissions: [],
    };
  }

  if (dbUser.twoFactorEnabled && !sessionTwoFactorVerified) {
    return {
      error: 'Forbidden',
      status: 403 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
      adminRole: null,
      permissions: [],
    };
  }

  if (options.requireTwoFactor && !dbUser.twoFactorEnabled) {
    return {
      error: 'Aktifkan autentikasi dua langkah untuk menjalankan tindakan sensitif ini',
      status: 403 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
      adminRole: null,
      permissions: [],
    };
  }
  if (
    options.requireTwoFactor &&
    !(await hasSensitiveAccessForSession(dbUser.id, session))
  ) {
    return {
      error: TWO_FACTOR_SENSITIVE_REQUIRED_MESSAGE,
      status: 403 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
      adminRole: null,
      permissions: [],
    };
  }

  return {
    error: null,
    status: 200 as const,
    session,
    userId: dbUser.id,
    email: dbUser.email,
    actor: { userId: dbUser.id, email: dbUser.email },
    adminRole,
    permissions: permissionsForAdminRole(adminRole),
  };
}

/**
 * Backward-compatible owner-only guard. New admin routes should request their
 * narrow permission through requireAdminPermission instead.
 */
export async function requireSuperAdmin() {
  return requireAdminPermission('admin_team.manage');
}
