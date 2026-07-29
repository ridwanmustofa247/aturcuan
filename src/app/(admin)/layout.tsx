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
  Users,
  X,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import UserAccountMenu from '@/components/UserAccountMenu';
import MobileDashboardHeader from '@/components/MobileDashboardHeader';

function AdminSidebar({
  isOpen,
  setIsOpen,
}: {
  isOpen: boolean;
  setIsOpen: (val: boolean) => void;
}) {
  const pathname = usePathname();

  const navItems = [
    { name: 'Ringkasan', path: '/admin', icon: Gauge, exact: true },
    { name: 'Kelola User', path: '/admin/users', icon: Users, exact: false },
    { name: 'Perusahaan', path: '/admin/companies', icon: Building2, exact: false },
    { name: 'Kelola Langganan', path: '/admin/subscriptions', icon: CreditCard, exact: false },
    { name: 'Plan & Harga', path: '/admin/plans', icon: Tags, exact: false },
    { name: 'Marketplace', path: '/admin/marketplace', icon: Store, exact: false },
    { name: 'Analitik', path: '/admin/analytics', icon: BarChart3, exact: false },
    { name: 'Audit Log', path: '/admin/audit-logs', icon: ClipboardList, exact: false },
    { name: 'Kembali ke App', path: '/dashboard', icon: LayoutDashboard, exact: true },
  ];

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
  const adminUser = session?.user as
    | {
        name?: string | null;
        email?: string | null;
        image?: string | null;
        isSuperAdmin?: boolean;
        twoFactorEnabled?: boolean;
        twoFactorVerified?: boolean;
      }
    | undefined;
  const isSuperAdmin = Boolean(adminUser?.isSuperAdmin);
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
    if (status === 'authenticated' && !isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [isSuperAdmin, needsTwoFactor, router, session?.user, status]);

  if (status === 'loading') {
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

  if (status === 'unauthenticated' || !isSuperAdmin) {
    return null;
  }

  return (
    <div className="dashboard-shell" style={{ display: 'flex' }}>
      <AdminSidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />

      <div className="dashboard-main">
        <MobileDashboardHeader pathname={pathname} onMenuClick={() => setIsSidebarOpen(true)} />
        <main className="main-content">{children}</main>
      </div>
    </div>
  );
}
