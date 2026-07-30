import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { SignJWT, createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
// @ts-ignore -- bcryptjs ships its own runtime declarations inconsistently in this project.
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { resolveNextAuthSecret } from '@/lib/auth-secret';
import { isEmailVerified } from '@/lib/email-verification';
import { issueTwoFactorCode, markTwoFactorVerified, verifyTwoFactorCode } from '@/lib/two-factor';
import { getSensitiveUntilISO } from '@/lib/two-factor';
import { ensureGoogleUser, findUserWithMembershipById, mapUserToSession } from '@/lib/bootstrap-company';

export const MOBILE_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const MOBILE_REFRESH_TOKEN_TTL_DAYS = 30;
const MOBILE_LOGIN_CHALLENGE_TTL_SECONDS = 5 * 60;
const DUMMY_PASSWORD_HASH =
  '$2b$10$oy3ebBMc0.PPJrodYT8IZ.Xuu0c7GNFtuAlmkGJ7eneCzRIGnktDi';

type MobileAccessClaims = JWTPayload & {
  typ?: string;
  sessionId?: string;
  deviceSessionId?: string;
};

type MobileLoginClaims = JWTPayload & {
  typ?: string;
  deviceId?: string;
  deviceLabel?: string;
  platform?: string;
};

export type MobileDeviceInput = {
  deviceId: string;
  deviceLabel: string;
  platform: string;
};

export type MobileTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export type NativeIdentity = {
  provider: 'GOOGLE' | 'APPLE';
  subject: string;
  email: string | null;
  name: string;
  image?: string | null;
};

function mobileSecret() {
  return new TextEncoder().encode(`${resolveNextAuthSecret()}:mobile-auth:v1`);
}

function digest(value: string) {
  return createHash('sha256').update(value).digest('base64url');
}

function equalText(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function cleanHeader(value: string | null, fallback: string, maxLength: number) {
  const normalized = (value || '').replace(/[\r\n]/g, '').trim();
  return (normalized || fallback).slice(0, maxLength);
}

export function mobileDeviceFromHeaders(headers: Headers): MobileDeviceInput {
  const rawDeviceId = cleanHeader(headers.get('x-aturcuan-device-id'), '', 128);
  // UUIDs are used by the native client. Keeping the character allowlist prevents log/header abuse.
  const deviceId = /^[a-zA-Z0-9_-]{16,128}$/.test(rawDeviceId) ? rawDeviceId : randomBytes(18).toString('base64url');
  return {
    deviceId,
    deviceLabel: cleanHeader(headers.get('x-aturcuan-device-name'), 'AturCuan Mobile', 80),
    platform: cleanHeader(headers.get('x-aturcuan-platform'), 'mobile', 20).toLowerCase(),
  };
}

function makeRefreshToken(sessionId: string) {
  return `${sessionId}.${randomBytes(32).toString('base64url')}`;
}

async function signAccessToken(input: {
  userId: string;
  sessionId: string;
  deviceSessionId: string;
}) {
  return new SignJWT({
    typ: 'aturcuan-mobile-access',
    sessionId: input.sessionId,
    deviceSessionId: input.deviceSessionId,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(input.userId)
    .setIssuedAt()
    .setExpirationTime(`${MOBILE_ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(mobileSecret());
}

async function signLoginChallenge(userId: string, device: MobileDeviceInput) {
  return new SignJWT({
    typ: 'aturcuan-mobile-2fa',
    deviceId: device.deviceId,
    deviceLabel: device.deviceLabel,
    platform: device.platform,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MOBILE_LOGIN_CHALLENGE_TTL_SECONDS}s`)
    .sign(mobileSecret());
}

async function sessionTokens(input: {
  sessionId: string;
  userId: string;
  deviceSessionId: string;
}): Promise<MobileTokens> {
  return {
    accessToken: await signAccessToken(input),
    refreshToken: makeRefreshToken(input.sessionId),
    expiresIn: MOBILE_ACCESS_TOKEN_TTL_SECONDS,
  };
}

async function updateTokenPair(input: {
  sessionId: string;
  userId: string;
  deviceSessionId: string;
}) {
  const tokens = await sessionTokens(input);
  await prisma.mobileAuthSession.update({
    where: { id: input.sessionId },
    data: {
      refreshTokenHash: digest(tokens.refreshToken),
      expiresAt: new Date(Date.now() + MOBILE_REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
      lastUsedAt: new Date(),
      revokedAt: null,
    },
  });
  return tokens;
}

export async function createMobileSession(userId: string, device: MobileDeviceInput) {
  const existing = await prisma.mobileAuthSession.findUnique({
    where: { userId_deviceId: { userId, deviceId: device.deviceId } },
    include: { deviceSession: true },
  });

  const userAgent = `AturCuan Mobile/${device.platform}; device=${device.deviceId}`;
  const canReuseDevice = Boolean(existing?.deviceSession && !existing.deviceSession.revokedAt);
  const deviceSession = canReuseDevice
    ? await prisma.deviceSession.update({
        where: { id: existing!.deviceSessionId },
        data: { deviceLabel: device.deviceLabel, userAgent, lastActiveAt: new Date() },
      })
    : await prisma.deviceSession.create({
        data: { userId, deviceLabel: device.deviceLabel, userAgent },
      });

  const session = existing
    ? await prisma.mobileAuthSession.update({
        where: { id: existing.id },
        data: { deviceSessionId: deviceSession.id, revokedAt: null, lastUsedAt: new Date() },
      })
    : await prisma.mobileAuthSession.create({
        data: {
          userId,
          deviceSessionId: deviceSession.id,
          deviceId: device.deviceId,
          // Replaced immediately below after a token including the generated id can be built.
          refreshTokenHash: '',
          expiresAt: new Date(),
        },
      });

  const tokens = await updateTokenPair({
    sessionId: session.id,
    userId,
    deviceSessionId: deviceSession.id,
  });

  return { tokens, deviceSessionId: deviceSession.id, mobileSessionId: session.id };
}

export async function refreshMobileSession(rawRefreshToken: string): Promise<MobileTokens | null> {
  const [sessionId, secret, ...rest] = rawRefreshToken.split('.');
  if (!sessionId || !secret || rest.length > 0) return null;

  const session = await prisma.mobileAuthSession.findUnique({
    where: { id: sessionId },
    include: { deviceSession: true },
  });
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.deviceSession.revokedAt ||
    !equalText(session.refreshTokenHash, digest(rawRefreshToken))
  ) {
    return null;
  }

  return updateTokenPair({
    sessionId: session.id,
    userId: session.userId,
    deviceSessionId: session.deviceSessionId,
  });
}

export async function revokeMobileSessionByRefreshToken(rawRefreshToken: string) {
  const [sessionId] = rawRefreshToken.split('.');
  if (!sessionId) return;
  await prisma.mobileAuthSession.updateMany({
    where: { id: sessionId, refreshTokenHash: digest(rawRefreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export function bearerTokenFromHeaders(headers: Headers) {
  const authorization = headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  return match?.[1]?.trim() || null;
}

export async function authenticateMobileAccessToken(rawToken: string) {
  let payload: MobileAccessClaims;
  try {
    const verified = await jwtVerify(rawToken, mobileSecret(), { algorithms: ['HS256'] });
    payload = verified.payload as MobileAccessClaims;
  } catch {
    return null;
  }

  if (
    payload.typ !== 'aturcuan-mobile-access' ||
    !payload.sub ||
    !payload.sessionId ||
    !payload.deviceSessionId
  ) {
    return null;
  }

  const session = await prisma.mobileAuthSession.findFirst({
    where: {
      id: payload.sessionId,
      userId: payload.sub,
      deviceSessionId: payload.deviceSessionId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      deviceSession: { revokedAt: null },
    },
    select: { id: true, userId: true, deviceSessionId: true },
  });
  if (!session) return null;

  // A successful API call is also a device-session heartbeat.
  void prisma.mobileAuthSession
    .update({ where: { id: session.id }, data: { lastUsedAt: new Date() } })
    .catch(() => undefined);
  void prisma.deviceSession
    .update({ where: { id: session.deviceSessionId }, data: { lastActiveAt: new Date() } })
    .catch(() => undefined);

  return session;
}

export async function createMobileTwoFactorChallenge(userId: string, device: MobileDeviceInput) {
  const result = await issueTwoFactorCode(userId, 'login');
  return {
    requiresTwoFactor: true as const,
    challenge: await signLoginChallenge(userId, device),
    message: result.message,
    emailSent: result.emailSent,
  };
}

export async function completeMobileTwoFactorChallenge(challenge: string, code: string) {
  let payload: MobileLoginClaims;
  try {
    const verified = await jwtVerify(challenge, mobileSecret(), { algorithms: ['HS256'] });
    payload = verified.payload as MobileLoginClaims;
  } catch {
    return null;
  }
  if (
    payload.typ !== 'aturcuan-mobile-2fa' ||
    !payload.sub ||
    !payload.deviceId ||
    !payload.deviceLabel ||
    !payload.platform
  ) {
    return null;
  }

  await verifyTwoFactorCode(payload.sub, code);
  await markTwoFactorVerified(payload.sub);
  const session = await createMobileSession(payload.sub, {
    deviceId: payload.deviceId,
    deviceLabel: payload.deviceLabel,
    platform: payload.platform,
  });
  return { ...session, userId: payload.sub, sensitiveUntil: getSensitiveUntilISO() };
}

export async function authenticateCredentials(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  const valid = await bcrypt.compare(
    password.length <= 128 ? password : '',
    user?.password || DUMMY_PASSWORD_HASH,
  );
  if (!user?.password || !valid || !isEmailVerified(user)) return null;
  return user;
}

function providerAudience(provider: NativeIdentity['provider']) {
  const values =
    provider === 'GOOGLE'
      ? [
          process.env.GOOGLE_IOS_CLIENT_ID,
          process.env.GOOGLE_ANDROID_CLIENT_ID,
          process.env.GOOGLE_CLIENT_ID,
        ]
      : [process.env.APPLE_IOS_CLIENT_ID, process.env.EXPO_PUBLIC_IOS_BUNDLE_ID];
  return values.filter((value): value is string => Boolean(value?.trim()));
}

export async function verifyNativeIdentityToken(
  provider: NativeIdentity['provider'],
  identityToken: string,
  fallback: { email?: string; name?: string } = {},
): Promise<NativeIdentity | null> {
  const audience = providerAudience(provider);
  if (!identityToken || audience.length === 0) return null;

  try {
    const isGoogle = provider === 'GOOGLE';
    const jwks = createRemoteJWKSet(
      new URL(isGoogle ? 'https://www.googleapis.com/oauth2/v3/certs' : 'https://appleid.apple.com/auth/keys'),
    );
    const { payload } = await jwtVerify(identityToken, jwks, {
      issuer: isGoogle ? ['https://accounts.google.com', 'accounts.google.com'] : 'https://appleid.apple.com',
      audience,
    });
    const subject = typeof payload.sub === 'string' ? payload.sub : '';
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : fallback.email?.trim().toLowerCase() || null;
    const verified = payload.email_verified;
    if (!subject || (isGoogle && (!email || (verified !== true && verified !== 'true')))) return null;
    const name = fallback.name?.trim() || (typeof payload.name === 'string' ? payload.name : '') || email?.split('@')[0] || 'Pengguna Apple';
    const image = typeof payload.picture === 'string' ? payload.picture : null;
    return { provider, subject, email, name, image };
  } catch {
    return null;
  }
}

export async function resolveNativeIdentity(identity: NativeIdentity) {
  const prior = await prisma.authIdentity.findUnique({
    where: { provider_subject: { provider: identity.provider, subject: identity.subject } },
  });
  let user = prior ? await findUserWithMembershipById(prior.userId) : null;
  if (!user) {
    if (!identity.email) {
      throw new Error('Apple tidak mengirim email untuk akun baru. Coba lagi dari perangkat pertama Anda.');
    }
    user = await ensureGoogleUser({ name: identity.name, email: identity.email, image: identity.image });
    await prisma.authIdentity.upsert({
      where: { provider_subject: { provider: identity.provider, subject: identity.subject } },
      create: { userId: user.id, provider: identity.provider, subject: identity.subject, email: identity.email },
      update: { email: identity.email },
    });
  }
  return user;
}

export async function mobileUserPayload(userId: string) {
  const user = await findUserWithMembershipById(userId);
  if (!user) return null;
  const mapped = mapUserToSession(user, user.activeCompanyId);
  return {
    user: {
      ...mapped,
      twoFactorEnabled: user.twoFactorEnabled,
      twoFactorVerified: !user.twoFactorEnabled || Boolean(user.twoFactorVerifiedAt),
      needsOnboarding: user.members.length === 0,
    },
  };
}
