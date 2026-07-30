'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  BarChart3,
  Building2,
  ClipboardList,
  CreditCard,
  Gauge,
  LayoutDashboard,
  Store,
  Tags,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import UserAccountMenu from '@/components/UserAccountMenu';
import MobileDashboardHeader from '@/components/MobileDashboardHeader';
import {
  AdminAccessProvider,
  type AdminAccessValue,
} from '@/components/AdminAccessProvider';
import TwoFactorSensitiveProvider from '@/components/TwoFactorSensitiveProvider';
import type { AdminPermission } from '@/lib/admin-permissions';

type AdminAccess = AdminAccessValue;
type AdminNavItem = {
  name: string;
  path: string;
  icon: typeof Gauge;
  exact: boolean;
  permission?: AdminPermission;
};

function permissionForAdminPath(pathname: string): AdminPermission {
  if (pathname.startsWith('/admin/team')) return 'admin_team.manage';
  if (pathname.startsWith('/admin/users')) return 'users.read';
  if (pathname.startsWith('/admin/subscriptions')) return 'subscriptions.manage';
  if (pathname.startsWith('/admin/companies')) return 'companies.read';
  if (pathname.startsWith('/admin/plans')) return 'plans.read';
  if (pathname.startsWith('/admin/marketplace')) return 'marketplace.read';
  if (pathname.startsWith('/admin/analytics')) return 'analytics.read';
  if (pathname.startsWith('/admin/audit-logs')) return 'audit.read';
  return 'overview.read';
}

function AdminSidebar({
  isOpen,
  setIsOpen,
  access,
}: {
  isOpen: boolean;
  setIsOpen: (val: boolean) => void;
  access: AdminAccess;
}) {
  const pathname = usePathname();

  const allNavItems: AdminNavItem[] = [
    { name: 'Ringkasan', path: '/admin', icon: Gauge, exact: true, permission: 'overview.read' },
    { name: 'Kelola User', path: '/admin/users', icon: Users, exact: false, permission: 'users.read' },
    { name: 'Perusahaan', path: '/admin/companies', icon: Building2, exact: false, permission: 'companies.read' },
    { name: 'Kelola Langganan', path: '/admin/subscriptions', icon: CreditCard, exact: false, permission: 'subscriptions.manage' },
    { name: 'Plan & Harga', path: '/admin/plans', icon: Tags, exact: false, permission: 'plans.read' },
    { name: 'Marketplace', path: '/admin/marketplace', icon: Store, exact: false, permission: 'marketplace.read' },
    { name: 'Analitik', path: '/admin/analytics', icon: BarChart3, exact: false, permission: 'analytics.read' },
    { name: 'Audit Log', path: '/admin/audit-logs', icon: ClipboardList, exact: false, permission: 'audit.read' },
    { name: 'Tim Admin', path: '/admin/team', icon: UserCog, exact: false, permission: 'admin_team.manage' },
    { name: 'Kembali ke App', path: '/dashboard', icon: LayoutDashboard, exact: true },
  ];
  const navItems = allNavItems.filter(
    (item) => !item.permission || access.permissions.includes(item.permission)
  );

  return (
    <>
      {isOpen && (
        <div
          className="modal-overlay"
          style={{ zIndex: 90, animation: 'none' }}
          onClick={() => setIsOpen(false)}
        />
      )}
      <div className={`sidebar admin-sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <BrandLogo size={24} />
          <div className="sidebar-brand">
            Admin<span>Panel</span>
          </div>
          <button
            className="mobile-menu-btn sidebar-close-mobile"
            style={{ position: 'relative', top: 0, left: 'auto', marginLeft: 'auto', border: 'none' }}
            onClick={() => setIsOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-nav">
          <div className="sidebar-section">
            <div className="sidebar-section-title">PLATFORM</div>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.exact ? pathname === item.path : pathname.startsWith(item.path);
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  className={`nav-link ${isActive ? 'active' : ''}`}
                  onClick={() => setIsOpen(false)}
                >
                  <Icon size={18} />
                  <span className="nav-link-label">{item.name}</span>
                </Link>
              );
            })}
          </div>
        </div>

        <div className="sidebar-footer">
          <div className="admin-role-indicator">
            <span>Hak akses</span>
            <strong>{access.roleLabel}</strong>
          </div>
          <UserAccountMenu isCollapsed={false} onNavigate={() => setIsOpen(false)} />
        </div>
      </div>
    </>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [access, setAccess] = useState<AdminAccess | null>(null);
  const [accessLoading, setAccessLoading] = useState(true);
  const adminUser = session?.user as
    | {
        name?: string | null;
        email?: string | null;
        image?: string | null;
        isSuperAdmin?: boolean;
        adminRole?: string | null;
        adminAccessEnabled?: boolean;
        twoFactorEnabled?: boolean;
        twoFactorVerified?: boolean;
      }
    | undefined;
  const hasSessionAdminAccess = Boolean(
    adminUser?.isSuperAdmin ||
      (adminUser?.adminAccessEnabled && adminUser.adminRole)
  );
  const needsTwoFactor = Boolean(
    adminUser?.twoFactorEnabled && adminUser.twoFactorVerified === false
  );

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
      return;
    }
    if (status === 'authenticated' && session?.user) {
      if (needsTwoFactor) {
        router.replace('/verify-2fa');
        return;
      }
    }
    if (status === 'authenticated' && !hasSessionAdminAccess) {
      router.replace('/dashboard');
    }
  }, [hasSessionAdminAccess, needsTwoFactor, router, session?.user, status]);

  useEffect(() => {
    if (
      status !== 'authenticated' ||
      !hasSessionAdminAccess ||
      needsTwoFactor
    ) {
      return;
    }

    let active = true;
    void fetch('/api/admin/access')
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<AdminAccess>;
      })
      .then((nextAccess) => {
        if (active) setAccess(nextAccess);
      })
      .catch(() => {
        if (active) router.replace('/dashboard');
      })
      .finally(() => {
        if (active) setAccessLoading(false);
      });

    return () => {
      active = false;
    };
  }, [hasSessionAdminAccess, needsTwoFactor, router, status]);

  useEffect(() => {
    if (
      access &&
      !access.permissions.includes(permissionForAdminPath(pathname))
    ) {
      router.replace('/admin');
    }
  }, [access, pathname, router]);

  if (status === 'loading' || accessLoading) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BrandLogo variant="mark" size={40} style={{ animation: 'pulse 1.5s infinite' }} />
      </div>
    );
  }

  if (
    status === 'authenticated' &&
    session?.user &&
    needsTwoFactor
  ) {
    return null;
  }

  if (status === 'unauthenticated' || !hasSessionAdminAccess || !access) {
    return null;
  }

  return (
    <div className="dashboard-shell" style={{ display: 'flex' }}>
      <AdminSidebar
        isOpen={isSidebarOpen}
        setIsOpen={setIsSidebarOpen}
        access={access}
      />

      <div className="dashboard-main">
        <MobileDashboardHeader pathname={pathname} onMenuClick={() => setIsSidebarOpen(true)} />
        <main className="main-content">
          <TwoFactorSensitiveProvider>
            <AdminAccessProvider value={access}>{children}</AdminAccessProvider>
          </TwoFactorSensitiveProvider>
        </main>
      </div>
    </div>
  );
}
