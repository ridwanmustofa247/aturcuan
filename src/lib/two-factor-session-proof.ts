import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';

const PROOF_TTL_MS = 60 * 1000;

function digest(value: string) {
  return createHash('sha256').update(value).digest('base64url');
}

function requestHash(userId: string, sessionId?: string | null) {
  return userId + ':' + (sessionId || 'no-session');
}

export async function createTwoFactorSessionProof(userId: string, sessionId?: string | null) {
  const proof = randomBytes(32).toString('base64url');
  await prisma.apiIdempotencyKey.create({
    data: {
      scope: 'two-factor-session',
      key: digest(proof),
      requestHash: requestHash(userId, sessionId),
      statusCode: 201,
      responseJson: '{}',
      expiresAt: new Date(Date.now() + PROOF_TTL_MS),
    },
  });
  return proof;
}

export async function consumeTwoFactorSessionProof(userId: string, proof: string, sessionId?: string | null) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(proof)) return false;
  const consumed = await prisma.apiIdempotencyKey.deleteMany({
    where: {
      scope: 'two-factor-session',
      key: digest(proof),
      requestHash: requestHash(userId, sessionId),
      expiresAt: { gt: new Date() },
    },
  });
  return consumed.count === 1;
}
