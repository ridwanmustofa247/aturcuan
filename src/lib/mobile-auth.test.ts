import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/auth-secret', () => ({ resolveNextAuthSecret: () => 'test-secret' }));
vi.mock('@/lib/email-verification', () => ({ isEmailVerified: () => true }));
vi.mock('@/lib/two-factor', () => ({
  issueTwoFactorCode: vi.fn(),
  markTwoFactorVerified: vi.fn(),
  verifyTwoFactorCode: vi.fn(),
  getSensitiveUntilISO: () => '2099-01-01T00:00:00.000Z',
}));
vi.mock('@/lib/bootstrap-company', () => ({
  ensureGoogleUser: vi.fn(),
  findUserWithMembershipById: vi.fn(),
  mapUserToSession: vi.fn(),
}));

import { bearerTokenFromHeaders, mobileDeviceFromHeaders } from './mobile-auth';

describe('mobile auth request parsing', () => {
  it('extracts an RFC-style bearer token only', () => {
    expect(bearerTokenFromHeaders(new Headers({ authorization: 'Bearer token-value' }))).toBe('token-value');
    expect(bearerTokenFromHeaders(new Headers({ authorization: 'Basic something' }))).toBeNull();
    expect(bearerTokenFromHeaders(new Headers())).toBeNull();
  });

  it('uses a stable valid installation id and sanitizes device labels', () => {
    const device = mobileDeviceFromHeaders(new Headers({
      'x-aturcuan-device-id': 'native-device-1234567890',
      'x-aturcuan-device-name': '  Pixel 8 Pro  ',
      'x-aturcuan-platform': 'ANDROID',
    }));
    expect(device.deviceId).toBe('native-device-1234567890');
    expect(device.deviceLabel).toBe('Pixel 8 Pro');
    expect(device.platform).toBe('android');
  });

  it('replaces an invalid installation id instead of passing it to persistence', () => {
    const device = mobileDeviceFromHeaders(new Headers({ 'x-aturcuan-device-id': '../../bad' }));
    expect(device.deviceId).not.toBe('../../bad');
    expect(device.deviceId.length).toBeGreaterThanOrEqual(16);
  });
});
