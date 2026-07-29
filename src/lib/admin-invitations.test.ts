import { describe, expect, it } from 'vitest';
import {
  ADMIN_INVITATION_EXPIRY_DAYS,
  adminInvitationExpiry,
  buildAdminInvitationUrl,
  generateAdminInvitationToken,
} from './admin-invitations';

describe('admin invitations', () => {
  it('creates high-entropy URL-safe tokens', () => {
    const token = generateAdminInvitationToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('builds a registration URL with the invited email', () => {
    const url = new URL(
      buildAdminInvitationUrl('secret-token', 'staff+ops@example.com')
    );
    expect(url.pathname).toBe('/register');
    expect(url.searchParams.get('adminInvite')).toBe('secret-token');
    expect(url.searchParams.get('email')).toBe('staff+ops@example.com');
  });

  it('expires invitations after the configured number of days', () => {
    const from = new Date('2026-07-30T00:00:00.000Z');
    expect(adminInvitationExpiry(from).toISOString()).toBe(
      `2026-08-0${ADMIN_INVITATION_EXPIRY_DAYS - 1}T00:00:00.000Z`
    );
  });
});
