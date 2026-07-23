import { createHmac, timingSafeEqual } from 'crypto';
import { resolveNextAuthSecret } from './auth-secret';

function getPepper(): string {
  return `${resolveNextAuthSecret()}:aturcuan-otp-v1`;
}

export function hashAtRest(value: string): string {
  return createHmac('sha256', getPepper()).update(value, 'utf8').digest('hex');
}

export function timingSafeEqualString(left: string, right: string): boolean {
  try {
    const a = Buffer.from(left, 'utf8');
    const b = Buffer.from(right, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function secretsMatch(
  stored: string | null | undefined,
  presented: string
): boolean {
  if (!stored || !presented) return false;
  const hashedPresented = hashAtRest(presented);
  if (timingSafeEqualString(stored, hashedPresented)) return true;
  if (stored.length === presented.length && timingSafeEqualString(stored, presented)) {
    return true;
  }
  return false;
}
