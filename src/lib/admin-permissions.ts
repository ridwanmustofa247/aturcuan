export const ADMIN_ROLES = [
  'OWNER',
  'OPERATIONS',
  'BILLING',
  'SUPPORT',
  'ANALYST',
] as const;

export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  OWNER: 'Owner / Super Admin',
  OPERATIONS: 'Admin Operasional',
  BILLING: 'Admin Billing',
  SUPPORT: 'Customer Support',
  ANALYST: 'Viewer / Analyst',
};

export const ADMIN_ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  OWNER: 'Akses penuh, termasuk mengelola anggota tim admin.',
  OPERATIONS: 'Mengelola user, perusahaan, langganan, dan operasional marketplace.',
  BILLING: 'Mengelola langganan, plan, harga, dan analitik bisnis.',
  SUPPORT: 'Melihat user dan perusahaan serta menjalankan tindakan dukungan keamanan.',
  ANALYST: 'Hanya melihat ringkasan, perusahaan, marketplace, analitik, dan audit.',
};

export const ADMIN_PERMISSIONS = [
  'overview.read',
  'users.read',
  'users.manage',
  'user_security.manage',
  'companies.read',
  'subscriptions.manage',
  'plans.read',
  'plans.manage',
  'marketplace.read',
  'marketplace.retry',
  'support_tickets.read',
  'support_tickets.manage',
  'analytics.read',
  'audit.read',
  'admin_team.manage',
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

const ALL_PERMISSIONS = [...ADMIN_PERMISSIONS];

export const ADMIN_ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  OWNER: ALL_PERMISSIONS,
  OPERATIONS: [
    'overview.read',
    'users.read',
    'users.manage',
    'user_security.manage',
    'companies.read',
    'subscriptions.manage',
    'marketplace.read',
    'marketplace.retry',
    'support_tickets.read',
    'support_tickets.manage',
    'analytics.read',
    'audit.read',
  ],
  BILLING: [
    'overview.read',
    'companies.read',
    'subscriptions.manage',
    'plans.read',
    'plans.manage',
    'analytics.read',
  ],
  SUPPORT: [
    'overview.read',
    'users.read',
    'user_security.manage',
    'companies.read',
    'support_tickets.read',
    'support_tickets.manage',
  ],
  ANALYST: [
    'overview.read',
    'companies.read',
    'plans.read',
    'marketplace.read',
    'analytics.read',
    'audit.read',
  ],
};

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && ADMIN_ROLES.includes(value as AdminRole);
}

export function permissionsForAdminRole(role: AdminRole): AdminPermission[] {
  return [...ADMIN_ROLE_PERMISSIONS[role]];
}

export function adminRoleHasPermission(
  role: AdminRole,
  permission: AdminPermission
): boolean {
  return ADMIN_ROLE_PERMISSIONS[role].includes(permission);
}

export function resolveAdminRole(user: {
  adminRole?: string | null;
  adminAccessEnabled?: boolean | null;
  isSuperAdmin?: boolean | null;
}): AdminRole | null {
  if (
    user.adminAccessEnabled &&
    user.adminRole &&
    isAdminRole(user.adminRole)
  ) {
    return user.adminRole;
  }

  // Existing installations used only this flag. It maps safely to OWNER until
  // the bootstrap migration stores the explicit role.
  if (user.isSuperAdmin && !user.adminRole) return 'OWNER';
  return null;
}
