import { describe, expect, it } from 'vitest';
import {
  adminRoleHasPermission,
  permissionsForAdminRole,
  resolveAdminRole,
} from './admin-permissions';

describe('admin permissions', () => {
  it('grants every permission to owner', () => {
    expect(adminRoleHasPermission('OWNER', 'admin_team.manage')).toBe(true);
    expect(adminRoleHasPermission('OWNER', 'plans.manage')).toBe(true);
  });

  it('lets customer support manage tickets without plan or user management', () => {
    expect(adminRoleHasPermission('SUPPORT', 'users.read')).toBe(true);
    expect(adminRoleHasPermission('SUPPORT', 'user_security.manage')).toBe(true);
    expect(adminRoleHasPermission('SUPPORT', 'support_tickets.read')).toBe(true);
    expect(adminRoleHasPermission('SUPPORT', 'support_tickets.manage')).toBe(true);
    expect(adminRoleHasPermission('SUPPORT', 'plans.manage')).toBe(false);
    expect(adminRoleHasPermission('SUPPORT', 'users.manage')).toBe(false);
  });

  it('keeps support tickets away from billing and analyst roles', () => {
    expect(adminRoleHasPermission('BILLING', 'support_tickets.read')).toBe(false);
    expect(adminRoleHasPermission('ANALYST', 'support_tickets.read')).toBe(false);
  });

  it('returns a defensive permission copy', () => {
    const permissions = permissionsForAdminRole('ANALYST');
    permissions.length = 0;
    expect(adminRoleHasPermission('ANALYST', 'analytics.read')).toBe(true);
  });

  it('maps legacy super admins to owner', () => {
    expect(
      resolveAdminRole({
        isSuperAdmin: true,
        adminRole: null,
        adminAccessEnabled: false,
      })
    ).toBe('OWNER');
  });

  it('does not grant a disabled stored role', () => {
    expect(
      resolveAdminRole({
        isSuperAdmin: false,
        adminRole: 'OPERATIONS',
        adminAccessEnabled: false,
      })
    ).toBeNull();
  });
});
