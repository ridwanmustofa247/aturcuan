'use client';

import { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { CreditCard, LayoutDashboard, Users, X } from 'lucide-react';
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
    { name: 'Kelola User', path: '/admin', icon: Users, exact: true },
    { name: 'Kelola Langganan', path: '/admin/subscriptions', icon: CreditCard, exact: false },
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

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
      return;
    }
    if (status === 'authenticated' && session?.user) {
      const twoFactorEnabled = Boolean((session.user as any).twoFactorEnabled);
      const twoFactorVerified = (session.user as any).twoFactorVerified;
      if (twoFactorEnabled && twoFactorVerified === false) {
        router.replace('/verify-2fa');
        return;
      }
    }
    if (status === 'authenticated' && !(session?.user as any)?.isSuperAdmin) {
      router.replace('/dashboard');
    }
  }, [status, session, router]);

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
    Boolean((session.user as any).twoFactorEnabled) &&
    (session.user as any).twoFactorVerified === false
  ) {
    return null;
  }

  if (status === 'unauthenticated' || !(session?.user as any)?.isSuperAdmin) {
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
