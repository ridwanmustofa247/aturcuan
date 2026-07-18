import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const HANDOFF_TTL_MS = 15 * 60 * 1000;

function handoffSecret() {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (secret) return `${secret}:pwa-handoff`;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('NEXTAUTH_SECRET harus di-set di production');
  }
  return 'aturcuan-dev-only-secret-not-for-production:pwa-handoff';
}

function sign(payload: string) {
  return createHmac('sha256', handoffSecret()).update(payload).digest('base64url');
}

/** Short-lived token so a browser login can be claimed by the installed PWA. */
export function createPwaHandoffToken(userId: string) {
  const exp = Date.now() + HANDOFF_TTL_MS;
  const nonce = randomBytes(16).toString('hex');
  const payload = `${userId}.${exp}.${nonce}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyPwaHandoffToken(token: string): { userId: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;

  const [userId, expRaw, nonce, signature] = parts;
  if (!userId || !expRaw || !nonce || !signature) return null;

  const payload = `${userId}.${expRaw}.${nonce}`;
  const expected = sign(payload);

  try {
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }

  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || Date.now() > exp) return null;

  return { userId };
}
