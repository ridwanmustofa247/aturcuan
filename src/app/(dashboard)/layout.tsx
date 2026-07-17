'use client';

import { useState, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  TrendingUp,
  TrendingDown,
  FileBarChart,
  Settings,
  X,
  Wallet,
  PanelLeftClose,
  PanelLeft,
  Shield,
  CreditCard,
  Building2,
  HandCoins,
  Users,
} from 'lucide-react';
import UserAccountMenu from '@/components/UserAccountMenu';
import BrandLogo from '@/components/BrandLogo';
import MobileDashboardHeader from '@/components/MobileDashboardHeader';
import TrialBanner from '@/components/TrialBanner';
import TwoFactorSensitiveProvider from '@/components/TwoFactorSensitiveProvider';
import DeviceSessionSync from '@/components/DeviceSessionSync';

const SIDEBAR_COLLAPSE_KEY = 'aturcuan-sidebar-collapsed';
const LEGACY_SIDEBAR_COLLAPSE_KEY = 'laporanku-sidebar-collapsed';

function DashboardSidebar({
  isOpen,
  setIsOpen,
  isCollapsed,
  setIsCollapsed,
}: {
  isOpen: boolean;
  setIsOpen: (val: boolean) => void;
  isCollapsed: boolean;
  setIsCollapsed: (val: boolean) => void;
}) {
  const { data: session, status } = useSession();
  const pathname = usePathname();

  if (status === 'loading') return null;

  const user = session?.user as
    | {
        companyName?: string | null;
        companyLogo?: string | null;
        accountType?: string | null;
        planLabel?: string | null;
        effectivePlan?: string | null;
        isSuperAdmin?: boolean;
      }
    | undefined;

  const workspaceName =
    user?.accountType === 'INDIVIDUAL'
      ? user?.companyName || 'Akun individu'
      : user?.companyName || 'Workspace';
  const workspacePlan = user?.planLabel || user?.effectivePlan || 'Free';
  const workspaceTypeLabel = user?.accountType === 'INDIVIDUAL' ? 'Individu' : 'Bisnis';
  const workspaceLogo = user?.companyLogo || null;
  const effectivePlan = user?.effectivePlan || 'FREE';
  const canUseDebts = effectivePlan === 'PRO' || effectivePlan === 'BUSINESS';
  const canUsePayroll = canUseDebts;

  const navItems = [
    {
      section: 'UTAMA',
      items: [
        { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        { name: 'Pemasukan', path: '/income', icon: TrendingUp },
        { name: 'Pengeluaran', path: '/expenses', icon: TrendingDown },
        {
          name: 'Utang Piutang',
          path: '/debts',
          icon: HandCoins,
          badge: canUseDebts ? undefined : 'Pro',
        },
        {
          name: 'Gaji Karyawan',
          path: '/payroll',
          icon: Users,
          badge: canUsePayroll ? undefined : 'Pro',
        },
        { name: 'Rekening & Kantong', path: '/accounts', icon: Wallet },
      ],
    },
    {
      section: 'ANALISIS',
      items: [
        { name: 'Laporan', path: '/reports', icon: FileBarChart },
      ],
    },
    {
      section: 'LAINNYA',
      items: [
        { name: 'Langganan', path: '/billing', icon: CreditCard },
        { name: 'Pengaturan', path: '/settings', icon: Settings },
        ...(user?.isSuperAdmin
          ? [{ name: 'Admin Panel', path: '/admin', icon: Shield }]
          : []),
      ],
    },
  ];

  const toggleCollapse = () => {
    const next = !isCollapsed;
    setIsCollapsed(next);
    try {
      localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      {isOpen && (
        <div
          className="modal-overlay"
          style={{ zIndex: 90, animation: 'none' }}
          onClick={() => setIsOpen(false)}
        />
      )}
      <div className={`sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <BrandLogo />
          <div className="sidebar-brand">
            Atur<span>Cuan</span>
          </div>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleCollapse}
            title={isCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            aria-label={isCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {isCollapsed ? <PanelLeft size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <button
            className="mobile-menu-btn sidebar-close-mobile"
            style={{ position: 'relative', top: 0, left: 'auto', marginLeft: 'auto', border: 'none' }}
            onClick={() => setIsOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div
          className="sidebar-workspace"
          title={`${workspaceName} · ${workspacePlan} · ${workspaceTypeLabel}`}
        >
          <div className="sidebar-workspace-icon">
            {workspaceLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={workspaceLogo} alt={`Logo ${workspaceName}`} className="sidebar-workspace-logo" />
            ) : (
              <Building2 size={22} />
            )}
          </div>
          <div className="sidebar-workspace-info">
            <div className="sidebar-workspace-label">Workspace aktif</div>
            <div className="sidebar-workspace-name">{workspaceName}</div>
            <div className="sidebar-workspace-meta">
              {workspacePlan} · {workspaceTypeLabel}
            </div>
          </div>
        </div>

        <div className="sidebar-nav">
          {navItems.map((group, idx) => (
            <div key={idx} className="sidebar-section">
              <div className="sidebar-section-title">{group.section}</div>
              {group.items.map((item, i) => {
                const Icon = item.icon;
                const isActive = pathname === item.path || pathname.startsWith(item.path + '/');
                const badge = 'badge' in item ? item.badge : undefined;
                return (
                  <Link
                    key={i}
                    href={item.path}
                    className={`nav-link ${isActive ? 'active' : ''}`}
                    onClick={() => setIsOpen(false)}
                    title={item.name}
                  >
                    <Icon size={18} />
                    <span className="nav-link-label">{item.name}</span>
                    {badge ? <span className="nav-link-badge">{badge}</span> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>

        <div className="sidebar-footer">
          <UserAccountMenu isCollapsed={isCollapsed} onNavigate={() => setIsOpen(false)} />
        </div>
      </div>
    </>
  );
}

function DashboardLayoutInner({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    try {
      const stored =
        localStorage.getItem(SIDEBAR_COLLAPSE_KEY) ??
        localStorage.getItem(LEGACY_SIDEBAR_COLLAPSE_KEY);
      const collapsed = stored === '1';
      setIsCollapsed(collapsed);
      if (stored) localStorage.setItem(SIDEBAR_COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login');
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
    if (status === 'authenticated' && session?.user && !(session.user as any).companyId) {
      router.replace('/onboarding');
      return;
    }
    if (status === 'authenticated' && session?.user && (session.user as any).companyId) {
      if (pathname.startsWith('/setup') || pathname.startsWith('/billing') || pathname.startsWith('/settings') || pathname.startsWith('/admin')) {
        return;
      }
      let cancelled = false;
      (async () => {
        try {
          const res = await fetch('/api/setup');
          if (!res.ok || cancelled) return;
          const data = await res.json();
          if (!cancelled && !data.isComplete) {
            router.replace('/setup');
          }
        } catch {
          /* ignore */
        }
      })();
      return () => {
        cancelled = true;
      };
    }
  }, [status, session, router, pathname]);

  if (status === 'loading') {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BrandLogo size={40} style={{ animation: 'pulse 1.5s infinite' }} />
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return null;
  }

  if (
    status === 'authenticated' &&
    session?.user &&
    Boolean((session.user as any).twoFactorEnabled) &&
    (session.user as any).twoFactorVerified === false
  ) {
    return null;
  }

  if (status === 'authenticated' && session?.user && !(session.user as any).companyId) {
    return null;
  }

  return (
    <div className={`dashboard-shell ${isCollapsed ? 'sidebar-collapsed' : ''}`} style={{ display: 'flex' }}>
      <DashboardSidebar
        isOpen={isSidebarOpen}
        setIsOpen={setIsSidebarOpen}
        isCollapsed={isCollapsed}
        setIsCollapsed={setIsCollapsed}
      />

      <div className="dashboard-main">
        <MobileDashboardHeader pathname={pathname} onMenuClick={() => setIsSidebarOpen(true)} />
        <main className="main-content">
          <TrialBanner />
          {children}
        </main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <TwoFactorSensitiveProvider>
      <DeviceSessionSync />
      <DashboardLayoutInner>{children}</DashboardLayoutInner>
    </TwoFactorSensitiveProvider>
  );
}
