import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import { randomUUID } from 'node:crypto';
// @ts-ignore
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';
import {
  ensureGoogleUser,
  findUserWithMembership,
  findUserWithMembershipById,
  mapUserToSession,
} from './bootstrap-company';
import { ensureSuperAdminFlag } from './admin';
import { isEmailVerified } from './email-verification';
import { getCompanySubscription } from './subscription/service';
import { resolveEffectivePlan, getTrialDaysRemaining } from './subscription/trial';
import { PLAN_LABELS } from './subscription/plans';
import {
  TWO_FACTOR_REQUIRED,
  getSensitiveUntilISO,
  issueTwoFactorCode,
  verifyTwoFactorCode,
  grantSensitiveAccess,
} from './two-factor';
import { isDeviceSessionActive } from './device-session';
import { checkRateLimitAsync, RATE_LIMITS } from './rate-limit';
import { verifyPwaHandoffToken } from './pwa-handoff';
import { resolveNextAuthSecret } from './auth-secret';
import { consumeTwoFactorSessionProof } from './two-factor-session-proof';

function looksLikeDatabaseId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 20 && /^c[a-z0-9]+$/i.test(id);
}

const DUMMY_PASSWORD_HASH =
  '$2b$10$oy3ebBMc0.PPJrodYT8IZ.Xuu0c7GNFtuAlmkGJ7eneCzRIGnktDi';

async function attachSubscriptionToToken(token: Record<string, unknown>, companyId: string | null) {
  if (!companyId) {
    token.plan = 'FREE';
    token.effectivePlan = 'FREE';
    token.planLabel = PLAN_LABELS.FREE;
    token.subscriptionStatus = 'ACTIVE';
    token.trialEndsAt = null;
    token.trialDaysRemaining = null;
    return token;
  }

  try {
    const sub = await getCompanySubscription(companyId);
    const effectivePlan = resolveEffectivePlan(sub);
    token.plan = sub.plan;
    token.effectivePlan = effectivePlan;
    token.planLabel = PLAN_LABELS[effectivePlan];
    token.subscriptionStatus = sub.status;
    token.trialEndsAt = sub.trialEndsAt?.toISOString() ?? null;
    token.trialDaysRemaining = getTrialDaysRemaining(sub);
  } catch (error) {
    console.error('attachSubscriptionToToken', error);
    token.plan = 'FREE';
    token.effectivePlan = 'FREE';
    token.planLabel = PLAN_LABELS.FREE;
    token.subscriptionStatus = 'ACTIVE';
    token.trialEndsAt = null;
    token.trialDaysRemaining = null;
  }
  return token;
}

async function syncTokenFromDatabase(token: Record<string, unknown>, email?: string | null) {
  if (!email) return token;

  const dbUser = await findUserWithMembership(email);
  if (!dbUser) return token;

  const preferredCompanyId =
    typeof dbUser.activeCompanyId === 'string' && dbUser.activeCompanyId.length > 0
      ? dbUser.activeCompanyId
      : null;
  const sessionUser = mapUserToSession(dbUser, preferredCompanyId);
  token.id = sessionUser.id;
  token.name = sessionUser.name;
  token.email = sessionUser.email;
  token.isSuperAdmin = sessionUser.isSuperAdmin;
  token.adminRole = sessionUser.adminRole;
  token.adminAccessEnabled = sessionUser.adminAccessEnabled;
  token.companyId = sessionUser.companyId;
  token.companyName = sessionUser.companyName;
  token.companyLogo = sessionUser.companyLogo;
  token.accountType = sessionUser.accountType;
  token.role = sessionUser.role;
  token.picture = sessionUser.image;
  token.twoFactorEnabled = Boolean(dbUser.twoFactorEnabled);
  // Verification is session-bound. A DB timestamp must never authorize a different JWT.
  token.twoFactorVerified =
    !dbUser.twoFactorEnabled || token.twoFactorVerified === true;
  token.sensitiveUntil = dbUser.twoFactorSensitiveUntil?.toISOString() ?? null;
  token.authVersion = dbUser.authVersion;
  await attachSubscriptionToToken(token, sessionUser.companyId);
  return token;
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    }),
    // One-time handoff so iOS PWAs can inherit a browser login (cookies are sandboxed).
    CredentialsProvider({
      id: 'pwa-handoff',
      name: 'PWA Handoff',
      credentials: {
        token: { label: 'Token', type: 'text' },
      },
      async authorize(credentials) {
        const parsed = await verifyPwaHandoffToken(
          typeof credentials?.token === 'string' ? credentials.token : '',
        );
        if (!parsed) {
          throw new Error('Sesi PWA tidak valid atau sudah kedaluwarsa. Silakan login lagi.');
        }

        const dbUser = await findUserWithMembershipById(parsed.userId);
        if (!dbUser) {
          throw new Error('Pengguna tidak ditemukan');
        }

        await ensureSuperAdminFlag(dbUser.id, dbUser.email);
        const refreshed = await findUserWithMembershipById(dbUser.id);
        const source = refreshed || dbUser;
        const sessionUser = mapUserToSession(source, source.activeCompanyId);
        return {
          ...sessionUser,
          twoFactorEnabled: Boolean(source.twoFactorEnabled),
          twoFactorVerified:
            !source.twoFactorEnabled || Boolean(source.twoFactorVerifiedAt),
          sensitiveUntil: source.twoFactorEnabled
            ? null
            : source.twoFactorSensitiveUntil?.toISOString() ?? getSensitiveUntilISO(),
          authVersion: source.authVersion,
        };
      },
    }),
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
        otp: { label: 'OTP', type: 'text' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error('Email dan password harus diisi');
        }

        const emailKey = credentials.email.trim().toLowerCase();
        const loginLimit = await checkRateLimitAsync(`email:${emailKey}`, RATE_LIMITS.login);
        if (!loginLimit.ok) {
          throw new Error(
            `Terlalu banyak percobaan login. Coba lagi dalam ${loginLimit.retryAfterSec} detik.`
          );
        }

        const otp = typeof credentials.otp === 'string' ? credentials.otp.trim() : '';

        const user = await prisma.user.findUnique({
          where: { email: emailKey },
          include: {
            members: {
              include: {
                company: {
                  select: {
                    id: true,
                    name: true,
                    logo: true,
                    accountType: true,
                  },
                },
              },
            },
          },
        });

        const candidatePassword =
          credentials.password.length <= 128 ? credentials.password : '';
        const isValid = await bcrypt.compare(
          candidatePassword,
          user?.password || DUMMY_PASSWORD_HASH,
        );
        if (!user || !user.password || !isValid) {
          throw new Error('Email atau password salah');
        }

        if (!isEmailVerified(user)) {
          throw new Error('Email belum diverifikasi. Silakan cek inbox Anda atau kirim ulang email verifikasi.');
        }

        if (user.twoFactorEnabled) {
          if (!otp) {
            const sendLimit = await checkRateLimitAsync(`user:${user.id}`, RATE_LIMITS.otpSend);
            if (!sendLimit.ok) {
              throw new Error(
                `Terlalu banyak permintaan kode. Coba lagi dalam ${sendLimit.retryAfterSec} detik.`
              );
            }
            await issueTwoFactorCode(user.id, 'login');
            throw new Error(TWO_FACTOR_REQUIRED);
          }
          const verifyLimit = await checkRateLimitAsync(`user:${user.id}`, RATE_LIMITS.otpVerify);
          if (!verifyLimit.ok) {
            throw new Error(
              `Terlalu banyak percobaan kode. Coba lagi dalam ${verifyLimit.retryAfterSec} detik.`
            );
          }
          await verifyTwoFactorCode(user.id, otp);
          await prisma.user.update({
            where: { id: user.id },
            data: { twoFactorVerifiedAt: new Date() },
          });
        } else {
          await prisma.user.update({
            where: { id: user.id },
            data: { twoFactorVerifiedAt: new Date() },
          });
        }

        await ensureSuperAdminFlag(user.id, user.email);

        const refreshed = await prisma.user.findUnique({
          where: { id: user.id },
          include: {
            members: {
              include: {
                company: {
                  select: {
                    id: true,
                    name: true,
                    logo: true,
                    accountType: true,
                  },
                },
              },
              orderBy: { id: 'asc' },
            },
          },
        });

        const sessionUser = mapUserToSession(
          refreshed || user,
          (refreshed || user).activeCompanyId
        );
        return {
          ...sessionUser,
          twoFactorEnabled: Boolean((refreshed || user).twoFactorEnabled),
          twoFactorVerified: true,
          sensitiveGrantPending: Boolean((refreshed || user).twoFactorEnabled && otp),
          sensitiveUntil:
            (refreshed || user).twoFactorSensitiveUntil?.toISOString() ?? getSensitiveUntilISO(),
          authVersion: (refreshed || user).authVersion,
        };
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider !== 'google') return true;

      if (!user.email) return false;

      try {
        const dbUser = await ensureGoogleUser({
          name: user.name || user.email.split('@')[0],
          email: user.email,
          image: user.image,
        });

        await ensureSuperAdminFlag(dbUser.id, dbUser.email);

        const refreshed = await findUserWithMembership(user.email);
        const source = refreshed || dbUser;
        const twoFactorEnabled = Boolean(source.twoFactorEnabled);

        if (twoFactorEnabled) {
          await prisma.user.update({
            where: { id: source.id },
            data: { twoFactorVerifiedAt: null },
          });
        } else {
          await prisma.user.update({
            where: { id: source.id },
            data: { twoFactorVerifiedAt: new Date() },
          });
        }

        const sessionUser = mapUserToSession(source, source.activeCompanyId);
        user.id = sessionUser.id;
        user.name = sessionUser.name;
        user.email = sessionUser.email;
        user.image = sessionUser.image;
        (user as any).companyId = sessionUser.companyId;
        (user as any).companyName = sessionUser.companyName;
        (user as any).companyLogo = sessionUser.companyLogo;
        (user as any).accountType = sessionUser.accountType;
        (user as any).role = sessionUser.role;
        (user as any).isSuperAdmin = sessionUser.isSuperAdmin;
        (user as any).adminRole = sessionUser.adminRole;
        (user as any).adminAccessEnabled = sessionUser.adminAccessEnabled;
        (user as any).twoFactorEnabled = twoFactorEnabled;
        (user as any).twoFactorVerified = !twoFactorEnabled;
        (user as any).sensitiveUntil = twoFactorEnabled
          ? null
          : source.twoFactorSensitiveUntil?.toISOString() ?? getSensitiveUntilISO();
        (user as any).authVersion = source.authVersion;

        return true;
      } catch (error) {
        console.error('Google sign-in error:', error);
        return false;
      }
    },
    async jwt({ token, user, trigger, session }) {
      let verifiedSessionProof = false;
      if (typeof (token as any).sessionId !== 'string') {
        (token as any).sessionId = randomUUID();
      }
      if (user) {
        token.id = user.id;
        token.name = user.name;
        token.email = user.email;
        token.isSuperAdmin = (user as any).isSuperAdmin ?? false;
        token.adminRole = (user as any).adminRole ?? null;
        token.adminAccessEnabled = Boolean((user as any).adminAccessEnabled);
        token.companyId = (user as any).companyId;
        token.companyName = (user as any).companyName;
        token.companyLogo = (user as any).companyLogo ?? null;
        token.accountType = (user as any).accountType;
        token.role = (user as any).role;
        token.picture = user.image;
        token.twoFactorEnabled = Boolean((user as any).twoFactorEnabled);
        token.twoFactorVerified =
          typeof (user as any).twoFactorVerified === 'boolean'
            ? (user as any).twoFactorVerified
            : !token.twoFactorEnabled;
        token.sensitiveUntil = (user as any).sensitiveUntil ?? null;
        token.authVersion = (user as any).authVersion;
        if ((user as any).sensitiveGrantPending && token.id && token.sessionId) {
          token.sensitiveUntil = await grantSensitiveAccess(
            String(token.id),
            String(token.sessionId)
          );
        }
        await attachSubscriptionToToken(token, (user as any).companyId ?? null);
      }

      // Client session.update() may only touch non-privileged display/device fields.
      // Privileged claims always re-sync from the database below.
      if (trigger === 'update' && session) {
        if (typeof session.name === 'string') token.name = session.name;
        if (session.image !== undefined) token.picture = session.image;
        if ((session as any).deviceSessionId !== undefined) {
          token.deviceSessionId = (session as any).deviceSessionId;
          delete (token as any).error;
        }
        const proof = (session as { twoFactorProof?: unknown }).twoFactorProof;
        if (typeof proof === 'string' && token.id) {
          verifiedSessionProof = await consumeTwoFactorSessionProof(String(token.id), proof, String(token.sessionId));
        }
      }

      if (token.deviceSessionId && token.id) {
        const active = await isDeviceSessionActive(
          String(token.id),
          String(token.deviceSessionId)
        );
        if (!active) {
          return { ...token, deviceSessionId: null, error: 'DeviceSessionRevoked' };
        }
        if ((token as any).error === 'DeviceSessionRevoked') {
          delete (token as any).error;
        }
      }

      if (
        trigger === 'update' ||
        user?.email ||
        !token.companyId ||
        !looksLikeDatabaseId(token.id) ||
        token.companyLogo === undefined ||
        token.twoFactorVerified === undefined ||
        token.authVersion === undefined
      ) {
        await syncTokenFromDatabase(token, (token.email as string) || user?.email);
      }
      if (verifiedSessionProof) {
        token.twoFactorVerified = true;
      }

      if (looksLikeDatabaseId(token.id)) {
        const currentUser = await prisma.user.findUnique({
          where: { id: String(token.id) },
          select: { authVersion: true },
        });
        if (
          !currentUser ||
          typeof token.authVersion !== 'number' ||
          token.authVersion !== currentUser.authVersion
        ) {
          return { ...token, deviceSessionId: null, error: 'SessionRevoked' };
        }
        if ((token as any).error === 'SessionRevoked') {
          delete (token as any).error;
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (
        (token as any).error === 'DeviceSessionRevoked' ||
        (token as any).error === 'SessionRevoked'
      ) {
        (session as any).error = (token as any).error;
      }
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).companyId = token.companyId;
        (session.user as any).companyName = token.companyName;
        (session.user as any).companyLogo = token.companyLogo ?? null;
        (session.user as any).accountType = token.accountType;
        (session.user as any).role = token.role;
        (session.user as any).isSuperAdmin = Boolean(token.isSuperAdmin);
        (session.user as any).adminRole = (token.adminRole as string | null) ?? null;
        (session.user as any).adminAccessEnabled = Boolean(token.adminAccessEnabled);
        (session.user as any).plan = token.plan;
        (session.user as any).effectivePlan = token.effectivePlan;
        (session.user as any).planLabel = token.planLabel;
        (session.user as any).subscriptionStatus = token.subscriptionStatus;
        (session.user as any).trialEndsAt = token.trialEndsAt;
        (session.user as any).trialDaysRemaining = token.trialDaysRemaining;
        (session.user as any).twoFactorEnabled = Boolean(token.twoFactorEnabled);
        (session.user as any).twoFactorVerified =
          token.twoFactorVerified === undefined ? true : Boolean(token.twoFactorVerified);
        (session.user as any).sensitiveUntil = (token.sensitiveUntil as string | null) ?? null;
        (session.user as any).sessionId = (token as any).sessionId;
        (session.user as any).deviceSessionId = (token.deviceSessionId as string | null) ?? null;
        (session.user as any).authVersion = token.authVersion;
        session.user.name = (token.name as string) || session.user.name;
        session.user.email = (token.email as string) || session.user.email;
        session.user.image = (token.picture as string | null | undefined) ?? null;
      }
      return session;
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },
  useSecureCookies: process.env.NODE_ENV === 'production',
  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === 'production'
          ? '__Secure-next-auth.session-token'
          : 'next-auth.session-token',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  },
  secret: resolveNextAuthSecret(),
};

export async function getUserSession(req?: any) {
  const { getServerSession } = await import('next-auth');
  const session = await getServerSession(authOptions);
  return session;
}
