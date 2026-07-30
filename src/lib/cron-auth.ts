import { timingSafeEqualString } from '@/lib/security-tokens';

export function verifyCronRequest(req: Request): boolean {
  const provided = req.headers.get('x-cron-secret') || '';
  const expected = process.env.CRON_SECRET?.trim() || '';
  const placeholder = /(change|replace|example|ganti|dev-only|your-secret)/i.test(expected);
  if (expected.length < 32 || placeholder) return false;
  return timingSafeEqualString(provided, expected);
}
