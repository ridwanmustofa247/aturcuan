import { describe, expect, it } from 'vitest';
import { auditExpiry, sanitizeAdminAuditValue } from '@/lib/admin-audit';

describe('admin audit sanitization', () => {
  it('removes sensitive fields recursively while preserving safe changes', () => {
    const result = sanitizeAdminAuditValue({
      email: 'owner@example.com',
      password: 'never-log-this',
      nested: {
        refreshToken: 'never-log-this',
        status: 'ACTIVE',
        credentialEnvelope: 'never-log-this',
      },
      rows: [{ plan: 'PRO', authorization: 'never-log-this' }],
    });

    expect(result).toEqual({
      email: 'owner@example.com',
      nested: { status: 'ACTIVE' },
      rows: [{ plan: 'PRO' }],
    });
  });

  it('retains audit rows for 365 days', () => {
    expect(auditExpiry(new Date('2026-01-01T00:00:00.000Z')).toISOString()).toBe(
      '2027-01-01T00:00:00.000Z'
    );
  });
});
