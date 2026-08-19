'use client';

import { useState, useEffect, useRef } from 'react';
import { useResilientSession } from '@/components/ResilientSessionProvider';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Activity,
  ArrowLeftRight,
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
  FileText,
  MessageCircle,
  ShoppingBag,
  CircleHelp,
} from 'lucide-react';
import UserAccountMenu from '@/components/UserAccountMenu';
import BrandLogo from '@/components/BrandLogo';
import MobileDashboardHeader from '@/components/MobileDashboardHeader';
import TrialBanner from '@/components/TrialBanner';
import SubscriptionExpiryBanner from '@/components/SubscriptionExpiryBanner';
import TwoFactorSensitiveProvider from '@/components/TwoFactorSensitiveProvider';
import DeviceSessionSync from '@/components/DeviceSessionSync';
import SubscriptionCapabilitiesProvider, {
  useSubscriptionCapabilities,
} from '@/components/SubscriptionCapabilitiesProvider';
import SupportUnreadBadge from '@/components/SupportUnreadBadge';
import SessionRecoveryFallback from '@/components/SessionRecoveryFallback';

const SIDEBAR_COLLAPSE_KEY = 'aturcuan-sidebar-collapsed';
const LEGACY_SIDEBAR_COLLAPSE_KEY = 'laporanku-sidebar-collapsed';
const GLOBAL_PAGE_HEADER_ROUTES = new Set([
  '/activity',
  '/transactions',
  '/invoices',
  '/debts',
  '/payroll',
  '/accounts',
  '/reports',
  '/marketplace',
  '/billing',
  '/support',
  '/settings',
]);

interface DashboardSessionUser {
  companyId?: string | null;
  companyName?: string | null;
  companyLogo?: string | null;
  accountType?: string | null;
  planLabel?: string | null;
  effectivePlan?: string | null;
  isSuperAdmin?: boolean;
  adminRole?: string | null;
  adminAccessEnabled?: boolean;
  twoFactorEnabled?: boolean;
  twoFactorVerified?: boolean;
}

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
  const { data: session, status } = useResilientSession();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sidebarRef = useRef<HTMLElement>(null);
  const settingsTab = searchParams.get('tab');
  const { features } = useSubscriptionCapabilities();

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sidebarRef.current?.focus();

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isOpen, setIsOpen]);

  if (status === 'loading') return null;

  const user = session?.user as DashboardSessionUser | undefined;

  const storedWorkspaceName = user?.companyName?.trim();
  const workspaceName =
    user?.accountType === 'INDIVIDUAL'
      ? storedWorkspaceName?.replace(/^Keuangan\s+Pribadi(?:\s+|$)/i, '').trim() ||
        'Akun individu'
      : storedWorkspaceName || 'Workspace';
  const workspacePlan = user?.planLabel || user?.effectivePlan || 'Free';
  const workspaceTypeLabel = user?.accountType === 'INDIVIDUAL' ? 'Individu' : 'Bisnis';
  const workspaceLogo = user?.companyLogo || null;
  const canUseDebts = features.debts;
  const canUsePayroll = features.payroll;
  const canUseInvoicing = features.invoicing;
  const canUseWhatsApp = features.whatsapp;
  const canUseMarketplace = features.marketplace;

  const navItems = [
    {
      section: 'UTAMA',
      items: [
        { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
        { name: 'Transaksi', path: '/transactions', icon: ArrowLeftRight },
      ],
    },
    {
      section: 'OPERASIONAL',
      items: [
        {
          name: 'Invoice & Penjualan',
          path: '/invoices',
          icon: FileText,
          badge: canUseInvoicing ? undefined : 'Pro',
        },
        {
          name: 'Utang Piutang',
          path: '/debts',
          icon: HandCoins,
          badge: canUseDebts ? undefined : 'Pro',
        },
        { name: 'Rekening & Kantong', path: '/accounts', icon: Wallet },
        {
          name: 'Gaji Karyawan',
          path: '/payroll',
          icon: Users,
          badge: canUsePayroll ? undefined : 'Pro',
        },
      ],
    },
    {
      section: 'INTEGRASI',
      items: [
        {
          name: 'Marketplace',
          path: '/marketplace',
          icon: ShoppingBag,
          badge: canUseMarketplace ? undefined : 'Pro',
        },
        {
          name: 'WhatsApp',
          path: '/settings?tab=whatsapp',
          icon: MessageCircle,
          badge: canUseWhatsApp ? undefined : 'Pro',
          match: (path: string, tab: string | null) =>
            path === '/settings' && tab === 'whatsapp',
        },
      ],
    },
    {
      section: 'ANALISIS & KONTROL',
      items: [
        { name: 'Laporan', path: '/reports', icon: FileBarChart },
        { name: 'Aktivitas', path: '/activity', icon: Activity },
      ],
    },
    {
      section: 'SISTEM',
      items: [
        { name: 'Langganan', path: '/billing', icon: CreditCard },
        {
          name: 'Pengaturan',
          path: '/settings',
          icon: Settings,
          match: (path: string, tab: string | null) =>
            path === '/settings' && tab !== 'whatsapp',
        },
        {
          name: 'Bantuan',
          path: '/support',
          icon: CircleHelp,
          suffix: <SupportUnreadBadge />,
        },
        ...(user?.isSuperAdmin || (user?.adminAccessEnabled && user?.adminRole)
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
          className="modal-overlay dashboard-sidebar-overlay"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        ref={sidebarRef}
        className={`sidebar ${isOpen ? 'open' : ''}`}
        aria-label="Navigasi dashboard"
        aria-modal={isOpen ? true : undefined}
        role={isOpen ? 'dialog' : undefined}
        tabIndex={isOpen ? -1 : undefined}
      >
        <div className="sidebar-header">
          <BrandLogo
            variant={isCollapsed ? 'mark' : 'wordmark'}
            size={isCollapsed ? 32 : 34}
            className="sidebar-logo"
          />
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleCollapse}
            title={isCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            aria-label={isCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {isCollapsed ? <PanelLeft size={16} /> : <PanelLeftClose size={16} />}
          </button>
          {isOpen && (
            <button
              type="button"
              className="sidebar-close-mobile"
              onClick={() => setIsOpen(false)}
              aria-label="Tutup menu navigasi"
            >
              <X size={20} />
            </button>
          )}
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
                const match = 'match' in item ? item.match : undefined;
                const isActive = match
                  ? match(pathname, settingsTab)
                  : pathname === item.path || pathname.startsWith(`${item.path}/`);
                const badge = 'badge' in item ? item.badge : undefined;
                const suffix = 'suffix' in item ? item.suffix : undefined;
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
                    {suffix}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>

        <div className="sidebar-footer">
          <UserAccountMenu isCollapsed={isCollapsed} onNavigate={() => setIsOpen(false)} />
        </div>
      </aside>
    </>
  );
}

function DashboardLayoutInner({ children }: { children: React.ReactNode }) {
  const { data: session, status, recoveryState, retrySession } = useResilientSession();
  const router = useRouter();
  const pathname = usePathname();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const sessionUser = session?.user as DashboardSessionUser | undefined;

  useEffect(() => {
    try {
      const stored =
        localStorage.getItem(SIDEBAR_COLLAPSE_KEY) ??
        localStorage.getItem(LEGACY_SIDEBAR_COLLAPSE_KEY);
      const collapsed = stored === '1';
      // Browser-only UI preference is synchronized after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIsCollapsed(collapsed);
      if (stored) localStorage.setItem(SIDEBAR_COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
      return;
    }
    if (status === 'authenticated' && sessionUser) {
      const twoFactorEnabled = Boolean(sessionUser.twoFactorEnabled);
      const twoFactorVerified = sessionUser.twoFactorVerified;
      if (twoFactorEnabled && twoFactorVerified === false) {
        router.replace('/verify-2fa');
        return;
      }
    }
    if (status === 'authenticated' && sessionUser && !sessionUser.companyId) {
      router.replace('/onboarding');
      return;
    }
    if (status === 'authenticated' && sessionUser?.companyId) {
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
  }, [status, sessionUser, router, pathname]);

  if (recoveryState === 'unavailable') {
    return <SessionRecoveryFallback onRetry={retrySession} />;
  }

  if (status === 'loading') {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <BrandLogo variant="mark" size={40} style={{ animation: 'pulse 1.5s infinite' }} />
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return null;
  }

  if (
    status === 'authenticated' &&
    sessionUser &&
    Boolean(sessionUser.twoFactorEnabled) &&
    sessionUser.twoFactorVerified === false
  ) {
    return null;
  }

  if (status === 'authenticated' && sessionUser && !sessionUser.companyId) {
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
        <main className={`main-content${GLOBAL_PAGE_HEADER_ROUTES.has(pathname) ? ' global-page-header' : ''}`}>
          <TrialBanner />
          <SubscriptionExpiryBanner />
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
      <SubscriptionCapabilitiesProvider>
        <DashboardLayoutInner>{children}</DashboardLayoutInner>
      </SubscriptionCapabilitiesProvider>
    </TwoFactorSensitiveProvider>
  );
}
