import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma';

const TTL_MS = 24 * 60 * 60 * 1000;

function valid(value: string, max: number) {
  return value.length > 0 && value.length <= max && /^[a-zA-Z0-9_./:-]+$/.test(value);
}

export type IdempotencyClaim =
  | { ok: true }
  | { ok: false; reason: 'missing' | 'reused' | 'duplicate' };

/**
 * Claims a mobile mutation key before domain work begins. A duplicate never runs
 * again; the client refetches canonical server data instead of risking a second
 * financial transaction after an ambiguous network failure.
 */
export async function claimMobileIdempotency(input: {
  companyId: string;
  userId: string;
  key: string | null;
  scope: string | null;
  requestHash: string | null;
}): Promise<IdempotencyClaim> {
  if (!input.key || !input.scope || !valid(input.key, 128) || !valid(input.scope, 180)) {
    return { ok: false, reason: 'missing' };
  }
  const scope = `mobile:${input.userId}:${input.companyId}:${input.scope}`;
  const requestHash = input.requestHash && valid(input.requestHash, 128)
    ? input.requestHash
    : createHash('sha256').update(`${input.userId}:${input.companyId}:${input.scope}`).digest('base64url');

  try {
    await prisma.apiIdempotencyKey.create({
      data: {
        scope,
        key: input.key,
        requestHash,
        statusCode: 202,
        responseJson: JSON.stringify({ pending: true }),
        expiresAt: new Date(Date.now() + TTL_MS),
      },
    });
    return { ok: true };
  } catch (error) {
    const existing = await prisma.apiIdempotencyKey.findUnique({
      where: { scope_key: { scope, key: input.key } },
      select: { requestHash: true },
    });
    if (!existing) throw error;
    return { ok: false, reason: existing.requestHash === requestHash ? 'duplicate' : 'reused' };
  }
}
