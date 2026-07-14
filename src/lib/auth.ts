import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
// @ts-ignore
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';
import { ensureGoogleUser, findUserWithMembership, mapUserToSession } from './bootstrap-company';
import { ensureSuperAdminFlag } from './admin';
import { isEmailVerified } from './email-verification';
import { getCompanySubscription } from './subscription/service';
import { resolveEffectivePlan, getTrialDaysRemaining } from './subscription/trial';
import { PLAN_LABELS } from './subscription/plans';

function looksLikeDatabaseId(id: unknown): boolean {
  return typeof id === 'string' && id.length >= 20 && /^c[a-z0-9]+$/i.test(id);
}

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
    typeof token.companyId === 'string' && token.companyId.length > 0
      ? token.companyId
      : null;
  const sessionUser = mapUserToSession(dbUser, preferredCompanyId);
  token.id = sessionUser.id;
  token.name = sessionUser.name;
  token.email = sessionUser.email;
  token.isSuperAdmin = sessionUser.isSuperAdmin;
  token.companyId = sessionUser.companyId;
  token.companyName = sessionUser.companyName;
  token.companyLogo = sessionUser.companyLogo;
  token.accountType = sessionUser.accountType;
  token.role = sessionUser.role;
  token.picture = sessionUser.image;
  await attachSubscriptionToToken(token, sessionUser.companyId);
  return token;
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    }),
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error('Email dan password harus diisi');
        }

        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
          include: {
            members: {
              include: {
                company: true,
              },
            },
          },
        });

        if (!user) {
          throw new Error('Email atau password salah');
        }

        if (!user.password) {
          throw new Error('Akun ini terdaftar dengan Google. Silakan masuk menggunakan Google.');
        }

        if (!isEmailVerified(user)) {
          throw new Error('Email belum diverifikasi. Silakan cek inbox Anda atau kirim ulang email verifikasi.');
        }

        const isValid = await bcrypt.compare(credentials.password, user.password);
        if (!isValid) {
          throw new Error('Email atau password salah');
        }

        await ensureSuperAdminFlag(user.id, user.email);

        const refreshed = await prisma.user.findUnique({
          where: { id: user.id },
          include: {
            members: {
              include: { company: true },
              orderBy: { id: 'asc' },
            },
          },
        });

        return mapUserToSession(refreshed || user);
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
        const sessionUser = mapUserToSession(refreshed || dbUser);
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

        return true;
      } catch (error) {
        console.error('Google sign-in error:', error);
        return false;
      }
    },
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.name = user.name;
        token.email = user.email;
        token.isSuperAdmin = (user as any).isSuperAdmin ?? false;
        token.companyId = (user as any).companyId;
        token.companyName = (user as any).companyName;
        token.companyLogo = (user as any).companyLogo ?? null;
        token.accountType = (user as any).accountType;
        token.role = (user as any).role;
        token.picture = user.image;
        await attachSubscriptionToToken(token, (user as any).companyId ?? null);
      }

      if (trigger === 'update' && session) {
        if (typeof session.name === 'string') token.name = session.name;
        if (session.image !== undefined) token.picture = session.image;
        if ((session as any).companyId !== undefined) token.companyId = (session as any).companyId;
        if ((session as any).companyName !== undefined) token.companyName = (session as any).companyName;
        if ((session as any).companyLogo !== undefined) token.companyLogo = (session as any).companyLogo;
        if ((session as any).accountType !== undefined) token.accountType = (session as any).accountType;
        if ((session as any).role !== undefined) token.role = (session as any).role;
        if ((session as any).isSuperAdmin !== undefined) {
          token.isSuperAdmin = (session as any).isSuperAdmin;
        }
        if ((session as any).plan !== undefined) token.plan = (session as any).plan;
        if ((session as any).effectivePlan !== undefined) {
          token.effectivePlan = (session as any).effectivePlan;
        }
        if ((session as any).planLabel !== undefined) token.planLabel = (session as any).planLabel;
        if ((session as any).subscriptionStatus !== undefined) {
          token.subscriptionStatus = (session as any).subscriptionStatus;
        }
        if ((session as any).trialEndsAt !== undefined) {
          token.trialEndsAt = (session as any).trialEndsAt;
        }
        if ((session as any).trialDaysRemaining !== undefined) {
          token.trialDaysRemaining = (session as any).trialDaysRemaining;
        }
        if ((session as any).companyId) {
          await attachSubscriptionToToken(token, (session as any).companyId as string);
        }
        return token;
      }

      if (
        user?.email ||
        !token.companyId ||
        !looksLikeDatabaseId(token.id) ||
        token.companyLogo === undefined
      ) {
        await syncTokenFromDatabase(token, (token.email as string) || user?.email);
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).companyId = token.companyId;
        (session.user as any).companyName = token.companyName;
        (session.user as any).companyLogo = token.companyLogo ?? null;
        (session.user as any).accountType = token.accountType;
        (session.user as any).role = token.role;
        (session.user as any).isSuperAdmin = Boolean(token.isSuperAdmin);
        (session.user as any).plan = token.plan;
        (session.user as any).effectivePlan = token.effectivePlan;
        (session.user as any).planLabel = token.planLabel;
        (session.user as any).subscriptionStatus = token.subscriptionStatus;
        (session.user as any).trialEndsAt = token.trialEndsAt;
        (session.user as any).trialDaysRemaining = token.trialDaysRemaining;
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
  secret: process.env.NEXTAUTH_SECRET || 'aturcuan-secret-key-change-in-production',
};

export async function getUserSession(req?: any) {
  const { getServerSession } = await import('next-auth');
  const session = await getServerSession(authOptions);
  return session;
}
