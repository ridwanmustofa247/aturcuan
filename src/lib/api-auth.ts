import { NextResponse } from 'next/server';
import { getServerSession, type Session } from 'next-auth';
import { headers } from 'next/headers';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { TWO_FACTOR_REQUIRED } from '@/lib/two-factor-constants';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import type { SubscriptionFeature } from '@/lib/subscription/types';
import { authenticateMobileAccessToken, bearerTokenFromHeaders } from '@/lib/mobile-auth';
import { claimMobileIdempotency } from '@/lib/idempotency';

export type MemberRole = 'OWNER' | 'ADMIN' | 'STAFF' | 'VIEWER';

export const ASSIGNABLE_ROLES = ['ADMIN', 'STAFF', 'VIEWER'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export type SessionUser = {
  userId: string;
  email: string;
  session: Session;
  deviceSessionId: string | null;
  activeCompanyId: string | null;
  isMobile: boolean;
  twoFactorEnabled: boolean;
  twoFactorVerified: boolean;
  /** Loaded from the database for server-side privileged feature checks. */
  isSuperAdmin: boolean;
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
  /** Allow VIEWER for a user-owned mutation such as creating or reading a support ticket. */
  allowViewerWrite?: boolean;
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
  // In Next 16, headers() is asynchronous. Reading it here also makes bearer-authenticated
  // route handlers explicitly request-time, which is required for a per-device session check.
  const requestHeaders = await headers();
  const bearer = bearerTokenFromHeaders(requestHeaders);
  const mobileSession = bearer ? await authenticateMobileAccessToken(bearer) : null;

  // An invalid explicit bearer token must never silently fall back to a browser cookie.
  if (bearer && !mobileSession) {
    return { ok: false, response: unauthorized() };
  }

  const session = mobileSession
    ? null
    : await getServerSession(authOptions);
  const email = session?.user?.email;
  const sessionUserId = mobileSession?.userId ?? (session?.user as { id?: string } | undefined)?.id;

  if ((!session?.user && !mobileSession) || (!email && !sessionUserId)) {
    return { ok: false, response: unauthorized() };
  }

  const dbUser = await prisma.user.findFirst({
    where: sessionUserId ? { id: sessionUserId } : { email: email! },
    select: {
      id: true,
      email: true,
      name: true,
      avatar: true,
      activeCompanyId: true,
      isSuperAdmin: true,
      twoFactorEnabled: true,
      twoFactorVerifiedAt: true,
      authVersion: true,
    },
  });

  if (!dbUser) {
    return { ok: false, response: unauthorized() };
  }

  const browserAuthVersion = (session?.user as { authVersion?: number } | undefined)?.authVersion;
  if (
    !mobileSession &&
    (((session as { error?: string } | null)?.error === 'SessionRevoked' ||
      (session as { error?: string } | null)?.error === 'DeviceSessionRevoked') ||
      typeof browserAuthVersion !== 'number' ||
      browserAuthVersion !== dbUser.authVersion)
  ) {
    return { ok: false, response: unauthorized('Sesi telah dicabut. Silakan masuk kembali.') };
  }

  const sessionTwoFactorVerified = mobileSession
    ? true
    : (session?.user as { twoFactorVerified?: boolean } | undefined)?.twoFactorVerified === true;
  const twoFactorVerified = !dbUser.twoFactorEnabled || sessionTwoFactorVerified;

  if (!options.allowUnverifiedTwoFactor && !twoFactorVerified) {
    return {
      ok: false,
      response: forbidden(
        'Verifikasi autentikasi 2 langkah diperlukan',
        TWO_FACTOR_REQUIRED
      ),
    };
  }

  const normalizedSession: Session = mobileSession
    ? ({
        user: {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name,
          image: dbUser.avatar,
          companyId: dbUser.activeCompanyId,
          deviceSessionId: mobileSession.deviceSessionId,
        } as Session['user'],
        expires: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      } as Session)
    : session!;

  return {
    ok: true,
    auth: {
      userId: dbUser.id,
      email: dbUser.email,
      session: normalizedSession,
      deviceSessionId: mobileSession?.deviceSessionId ??
        ((session?.user as { deviceSessionId?: string | null } | undefined)?.deviceSessionId ?? null),
      activeCompanyId: dbUser.activeCompanyId,
      isMobile: Boolean(mobileSession),
      twoFactorEnabled: dbUser.twoFactorEnabled,
      twoFactorVerified,
      isSuperAdmin: dbUser.isSuperAdmin,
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
      isSuperAdmin: true,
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

  if (options.write && membership.role === 'VIEWER' && !options.allowViewerWrite) {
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

  if (options.write && auth.isMobile) {
    const requestHeaders = await headers();
    const claim = await claimMobileIdempotency({
      companyId: membership.companyId,
      userId: auth.userId,
      key: requestHeaders.get('idempotency-key'),
      scope: requestHeaders.get('x-aturcuan-idempotency-scope'),
      requestHash: requestHeaders.get('x-aturcuan-request-hash'),
    });
    if (!claim.ok) {
      const message =
        claim.reason === 'missing'
          ? 'Aplikasi perlu mengirim Idempotency-Key untuk perubahan data.'
          : claim.reason === 'reused'
            ? 'Idempotency-Key tidak boleh dipakai untuk data yang berbeda.'
            : 'Permintaan ini sudah diproses. Muat ulang data untuk melihat hasil terbaru.';
      return { ok: false, response: NextResponse.json({ error: message, code: 'IDEMPOTENCY_REPLAY' }, { status: 409 }) };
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
      // Reload this flag with the company membership so a stale session cannot
      // retain privileged marketplace access after it has been revoked.
      isSuperAdmin: dbUser.isSuperAdmin,
      companyId: membership.companyId,
      role: membership.role,
    },
  };
}

export function isAssignableRole(role: string): role is AssignableRole {
  return (ASSIGNABLE_ROLES as readonly string[]).includes(role);
}
