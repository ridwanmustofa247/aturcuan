import type { Prisma } from '@prisma/client';

/** Revoke every browser/mobile session and invalidate all previously issued JWTs. */
export async function revokeAllUserSessions(
  tx: Prisma.TransactionClient,
  userId: string,
  revokedAt = new Date(),
) {
  const [user, web, mobile, whatsapp, sensitiveGrants] = await Promise.all([
    tx.user.update({
      where: { id: userId },
      data: {
        authVersion: { increment: 1 },
        twoFactorVerifiedAt: null,
        twoFactorSensitiveUntil: null,
        twoFactorCode: null,
        twoFactorExpires: null,
      },
      select: { authVersion: true },
    }),
    tx.deviceSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt },
    }),
    tx.mobileAuthSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt },
    }),
    tx.whatsAppLink.updateMany({
      where: { userId, status: 'ACTIVE' },
      data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
    }),
    tx.apiIdempotencyKey.deleteMany({
      where: { scope: 'two-factor-sensitive', requestHash: userId },
    }),
  ]);

  return {
    authVersion: user.authVersion,
    web: web.count,
    mobile: mobile.count,
    whatsapp: whatsapp.count,
    sensitiveGrants: sensitiveGrants.count,
    revokedAt,
  };
}
