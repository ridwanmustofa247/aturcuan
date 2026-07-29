import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export function getSuperAdminEmails(): string[] {
  return (process.env.SUPER_ADMIN_EMAILS || '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Bootstrap-only: promote users listed in SUPER_ADMIN_EMAILS.
 * Never demotes — Kelola User (UI) remains the source of truth for revoke.
 */
export async function ensureSuperAdminFlag(userId: string, email: string) {
  const emails = getSuperAdminEmails();
  if (!emails.includes(email.toLowerCase())) return;

  await prisma.user.update({
    where: { id: userId },
    data: { isSuperAdmin: true },
  });
}

export async function requireSuperAdmin() {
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
      twoFactorEnabled: true,
      twoFactorVerifiedAt: true,
    },
  });

  if (!dbUser?.isSuperAdmin) {
    return {
      error: 'Forbidden',
      status: 403 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
    };
  }

  if (dbUser.twoFactorEnabled && !dbUser.twoFactorVerifiedAt) {
    return {
      error: 'Forbidden',
      status: 403 as const,
      session: null,
      userId: null,
      email: null,
      actor: null,
    };
  }

  return {
    error: null,
    status: 200 as const,
    session,
    userId: dbUser.id,
    email: dbUser.email,
    actor: { userId: dbUser.id, email: dbUser.email },
  };
}
