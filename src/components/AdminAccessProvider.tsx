'use client';

import { createContext, useContext } from 'react';
import type {
  AdminPermission,
  AdminRole,
} from '@/lib/admin-permissions';

export type AdminAccessValue = {
  role: AdminRole;
  roleLabel: string;
  permissions: AdminPermission[];
};

const AdminAccessContext = createContext<AdminAccessValue | null>(null);

export function AdminAccessProvider({
  value,
  children,
}: {
  value: AdminAccessValue;
  children: React.ReactNode;
}) {
  return (
    <AdminAccessContext.Provider value={value}>
      {children}
    </AdminAccessContext.Provider>
  );
}

export function useAdminAccess() {
  const access = useContext(AdminAccessContext);
  if (!access) {
    throw new Error('useAdminAccess harus digunakan di dalam AdminAccessProvider');
  }
  return {
    ...access,
    hasPermission: (permission: AdminPermission) =>
      access.permissions.includes(permission),
  };
}

