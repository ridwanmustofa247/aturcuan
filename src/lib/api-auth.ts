import { NextResponse } from 'next/server';
import { getServerSession, type Session } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { TWO_FACTOR_REQUIRED } from '@/lib/two-factor-constants';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import type { SubscriptionFeature } from '@/lib/subscription/types';

export type MemberRole = 'OWNER' | 'ADMIN' | 'STAFF' | 'VIEWER';

export const ASSIGNABLE_ROLES = ['ADMIN', 'STAFF', 'VIEWER'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export type SessionUser = {
  userId: string;
  email: string;
  session: Session;
  twoFactorEnabled: boolean;
  twoFactorVerified: boolean;
};

export type CompanyAuth = SessionUser & {
  companyId: string;
  role: MemberRole;
};

type SessionOptions = {
  /** Allow API access before Google/login OTP is completed (2FA challenge endpoints only). */
  allowUnverifiedTwoFactor?: boolean;
};

type CompanyOptions = SessionOptions & {
  /** Reject VIEWER (and any role not allowed to mutate). Default false. */
  write?: boolean;
  /** If set, membership role must be one of these. */
  roles?: MemberRole[];
  /** Require an enabled subscription feature after membership is verified. */
  feature?: SubscriptionFeature;
};

function unauthorized(message = 'Unauthorized') {
  return NextResponse.json({ error: message }, { status: 401 });
}

function forbidden(message = 'Forbidden', code?: string) {
  return NextResponse.json(code ? { error: message, code } : { error: message }, { status: 403 });
}

function isMemberRole(value: string): value is MemberRole {
  return value === 'OWNER' || value === 'ADMIN' || value === 'STAFF' || value === 'VIEWER';
}

/**
 * Authenticated user with optional 2FA gate. Does not require company membership.
 */
export async function requireSession(
  options: SessionOptions = {}
): Promise<{ ok: true; auth: SessionUser } | { ok: false; response: NextResponse }> {
  const session = await getServerSession(authOptions);
  const email = session?.user?.email;
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id;

  if (!session?.user || (!email && !sessionUserId)) {
    return { ok: false, response: unauthorized() };
  }

  const dbUser = await prisma.user.findFirst({
    where: sessionUserId ? { id: sessionUserId } : { email: email! },
    select: {
      id: true,
      email: true,
      twoFactorEnabled: true,
      twoFactorVerifiedAt: true,
    },
  });

  if (!dbUser) {
    return { ok: false, response: unauthorized() };
  }

  const twoFactorVerified = !dbUser.twoFactorEnabled || Boolean(dbUser.twoFactorVerifiedAt);

  if (!options.allowUnverifiedTwoFactor && dbUser.twoFactorEnabled && !dbUser.twoFactorVerifiedAt) {
    return {
      ok: false,
      response: forbidden(
        'Verifikasi autentikasi 2 langkah diperlukan',
        TWO_FACTOR_REQUIRED
      ),
    };
  }

  return {
    ok: true,
    auth: {
      userId: dbUser.id,
      email: dbUser.email,
      session,
      twoFactorEnabled: dbUser.twoFactorEnabled,
      twoFactorVerified,
    },
  };
}

/**
 * Authenticated user with an active company membership loaded from the database
 * (activeCompanyId → membership), never from client-forged JWT claims alone.
 */
export async function requireCompanyAccess(
  options: CompanyOptions = {}
): Promise<{ ok: true; auth: CompanyAuth } | { ok: false; response: NextResponse }> {
  const sessionResult = await requireSession(options);
  if (!sessionResult.ok) return sessionResult;

  const { auth } = sessionResult;

  const dbUser = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: {
      activeCompanyId: true,
      members: {
        include: { company: { select: { id: true, name: true } } },
        orderBy: { id: 'asc' },
      },
    },
  });

  if (!dbUser || dbUser.members.length === 0) {
    return { ok: false, response: unauthorized('Workspace belum tersedia') };
  }

  const membership =
    (dbUser.activeCompanyId
      ? dbUser.members.find((m) => m.companyId === dbUser.activeCompanyId)
      : undefined) ?? dbUser.members[0];

  if (!membership || !isMemberRole(membership.role)) {
    return { ok: false, response: forbidden('Keanggotaan workspace tidak valid') };
  }

  if (options.write && membership.role === 'VIEWER') {
    return {
      ok: false,
      response: forbidden('Peran Viewer hanya dapat melihat data, tidak dapat mengubah'),
    };
  }

  if (options.roles && !options.roles.includes(membership.role)) {
    return { ok: false, response: forbidden() };
  }

  if (options.feature) {
    const violation = await requireFeature(membership.companyId, options.feature);
    if (violation) {
      return { ok: false, response: subscriptionError(violation) };
    }
  }

  // Keep activeCompanyId aligned if it was missing or stale
  if (dbUser.activeCompanyId !== membership.companyId) {
    await prisma.user.update({
      where: { id: auth.userId },
      data: { activeCompanyId: membership.companyId },
    });
  }

  return {
    ok: true,
    auth: {
      ...auth,
      companyId: membership.companyId,
      role: membership.role,
    },
  };
}

export function isAssignableRole(role: string): role is AssignableRole {
  return (ASSIGNABLE_ROLES as readonly string[]).includes(role);
}
