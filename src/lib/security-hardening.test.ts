import { afterEach, describe, expect, it, vi } from 'vitest';
import { getConfiguredAppOrigin } from './app-url';
import { verifyCronRequest } from './cron-auth';
import { safeInternalRedirectPath } from './safe-redirect';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('safeInternalRedirectPath', () => {
  it('preserves valid internal paths', () => {
    expect(safeInternalRedirectPath('/dashboard?period=month#summary')).toBe(
      '/dashboard?period=month#summary',
    );
  });

  it.each([
    'https://evil.example',
    '//evil.example/path',
    '/\\evil.example',
    '/%2f%2fevil.example',
    '/%5cevil.example',
    '/dashboard\u0000',
  ])('rejects external or ambiguous redirect %s', (value) => {
    expect(safeInternalRedirectPath(value)).toBe('/dashboard');
  });
});

describe('getConfiguredAppOrigin', () => {
  it('requires a canonical HTTPS origin in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXTAUTH_URL', 'http://example.com/path');
    expect(() => getConfiguredAppOrigin()).toThrow();
  });

  it('returns a valid configured origin', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXTAUTH_URL', 'https://app.aturcuan.com');
    expect(getConfiguredAppOrigin()).toBe('https://app.aturcuan.com');
  });
});

describe('verifyCronRequest', () => {
  it('rejects missing, short, and placeholder secrets', () => {
    vi.stubEnv('CRON_SECRET', 'ganti-dengan-string-random');
    expect(
      verifyCronRequest(
        new Request('https://app.aturcuan.com/api/cron', {
          headers: { 'x-cron-secret': 'ganti-dengan-string-random' },
        }),
      ),
    ).toBe(false);
  });

  it('accepts an exact strong secret', () => {
    const secret = '8cS6GqW1VwVw6vAL3yLo9XBVTz3JYjXgWmF4hfNq';
    vi.stubEnv('CRON_SECRET', secret);
    expect(
      verifyCronRequest(
        new Request('https://app.aturcuan.com/api/cron', {
          headers: { 'x-cron-secret': secret },
        }),
      ),
    ).toBe(true);
  });
});
