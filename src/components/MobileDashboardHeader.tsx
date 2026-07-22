'use client';

import { Menu } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import BrandLogo from '@/components/BrandLogo';

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/income': 'Pemasukan',
  '/expenses': 'Pengeluaran',
  '/invoices': 'Invoice & Penjualan',
  '/customers': 'Invoice & Penjualan',
  '/products': 'Invoice & Penjualan',
  '/inventory': 'Invoice & Penjualan',
  '/debts': 'Utang Piutang',
  '/payroll': 'Gaji Karyawan',
  '/accounts': 'Rekening & Kantong',
  '/budget': 'Rekening & Kantong',
  '/reports': 'Laporan',
  '/marketplace': 'Marketplace',
  '/settings': 'Pengaturan',
  '/admin': 'Admin Panel',
};

function getPageTitle(pathname: string, tab?: string | null) {
  if (pathname === '/settings' && tab === 'whatsapp') return 'WhatsApp';
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];

  const match = Object.entries(PAGE_TITLES).find(([path]) => pathname.startsWith(`${path}/`));
  return match?.[1] ?? 'AturCuan';
}

export default function MobileDashboardHeader({
  pathname,
  onMenuClick,
}: {
  pathname: string;
  onMenuClick: () => void;
}) {
  const searchParams = useSearchParams();
  const title = getPageTitle(pathname, searchParams.get('tab'));

  return (
    <>
      <header className="desktop-dashboard-header">
        <div className="desktop-dashboard-header-copy">
          <span>Workspace keuangan</span>
          <h1>{title}</h1>
        </div>
      </header>

      <header className="mobile-dashboard-header">
        <button
          type="button"
          className="mobile-header-menu-btn"
          onClick={onMenuClick}
          aria-label="Buka menu navigasi"
        >
          <Menu size={20} />
        </button>
        <div className="mobile-header-title-wrap">
          <span className="mobile-header-eyebrow">AturCuan</span>
          <h1 className="mobile-header-title">{title}</h1>
        </div>
        <div className="mobile-header-brand" aria-hidden="true">
          <BrandLogo variant="mark" size={24} />
        </div>
      </header>
    </>
  );
}
