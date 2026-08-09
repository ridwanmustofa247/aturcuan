'use client';

import { Menu } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import BrandLogo from '@/components/BrandLogo';

const PAGE_TITLES: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/activity': 'Aktivitas',
  '/transactions': 'Transaksi',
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
  '/billing': 'Langganan & Billing',
  '/support': 'Bantuan',
  '/settings': 'Pengaturan',
  '/admin': 'Admin Panel',
};

const PAGE_DESCRIPTIONS: Record<string, string> = {
  '/dashboard': 'Pantau posisi keuangan dan aktivitas terbaru',
  '/activity': 'Pantau pemasukan, pengeluaran, dan transfer terbaru',
  '/transactions': 'Catat dan kelola semua uang masuk maupun keluar',
  '/debts': 'Catat utang, piutang, dan pelunasan yang masuk ke kas',
  '/payroll': 'Kelola karyawan, absensi, gajian bulanan, dan slip gaji',
  '/accounts': 'Kelola rekening, kantong, alokasi, dan transfer dana',
  '/reports': 'Analisis dan ekspor laporan keuangan berdasarkan periode',
  '/marketplace': 'Pantau penjualan, biaya, dan laba toko online dari satu tempat',
  '/billing': 'Kelola paket langganan dan batas penggunaan workspace',
  '/support': 'Temukan jawaban cepat atau laporkan masalah kepada Tim AturCuan',
  '/settings': 'Kelola profil, keamanan, kategori, anggota, dan WhatsApp',
};

const INVOICE_PAGE_META: Record<string, Pick<PageHeaderMeta, 'title' | 'description'>> = {
  invoice: { title: 'Invoice', description: 'Pantau penagihan dan pembayaran pelanggan' },
  pelanggan: { title: 'Pelanggan', description: 'Kelola data pelanggan untuk pembuatan invoice' },
  produk: { title: 'Produk & Jasa', description: 'Kelola katalog produk dan jasa untuk item invoice' },
  inventori: { title: 'Inventori', description: 'Stok produk, penyesuaian manual, dan riwayat gerakan' },
};

type PageHeaderMeta = {
  eyebrow?: string;
  title: string;
  description?: string;
};

const ADMIN_PAGE_META: Array<{
  path: string;
  exact?: boolean;
  title: string;
  description: string;
}> = [
  { path: '/admin/users/', title: 'Keamanan User', description: 'Periksa verifikasi, perangkat aktif, dan keamanan akun pengguna.' },
  { path: '/admin/companies/', title: 'Detail Perusahaan', description: 'Periksa anggota, rekening, transaksi, langganan, dan integrasi workspace.' },
  { path: '/admin/subscriptions', title: 'Kelola Langganan', description: 'Atur paket, status, periode billing, dan trial setiap workspace.' },
  { path: '/admin/marketplace', title: 'Marketplace Admin', description: 'Pantau kesehatan koneksi toko, token, sinkronisasi, dan kegagalan resource.' },
  { path: '/admin/audit-logs', title: 'Audit Log', description: 'Tinjau riwayat tindakan sensitif dan perubahan yang dilakukan Admin.' },
  { path: '/admin/analytics', title: 'Analitik Admin', description: 'Analisis pertumbuhan user, perusahaan, paket, trial, dan langganan.' },
  { path: '/admin/support', title: 'Tiket Support', description: 'Kelola laporan pelanggan, assignment petugas, dan antrean prioritas Business.' },
  { path: '/admin/companies', exact: true, title: 'Kelola Perusahaan', description: 'Cari workspace, owner, aktivitas, paket, dan integrasi marketplace.' },
  { path: '/admin/users', exact: true, title: 'Kelola User', description: 'Lihat, tambah, edit, dan kelola user yang terdaftar di AturCuan.' },
  { path: '/admin/plans', title: 'Plan & Harga', description: 'Atur tampilan plan, batas sistem, akses fitur, dan harga berlangganan.' },
  { path: '/admin/team', title: 'Tim Admin', description: 'Kelola petugas, role, serta hak akses operasional Admin Panel.' },
  { path: '/admin', exact: true, title: 'Ringkasan Admin', description: 'Pantau pertumbuhan, aktivitas, paket, dan masalah operasional AturCuan.' },
];

function getPageMeta(pathname: string, tab?: string | null): PageHeaderMeta {
  if (pathname.startsWith('/admin')) {
    const adminMeta = ADMIN_PAGE_META.find((item) =>
      item.exact ? pathname === item.path : pathname.startsWith(item.path)
    );
    return {
      eyebrow: 'Admin Panel',
      title: adminMeta?.title || 'Admin Panel',
      description: adminMeta?.description,
    };
  }

  if (pathname === '/settings' && tab === 'whatsapp') {
    return { title: 'WhatsApp', description: 'Hubungkan WhatsApp untuk pencatatan transaksi yang lebih cepat' };
  }

  if (pathname === '/invoices') {
    const invoiceTab = tab === 'pelanggan' || tab === 'produk' || tab === 'inventori' ? tab : 'invoice';
    return INVOICE_PAGE_META[invoiceTab];
  }

  if (PAGE_TITLES[pathname]) {
    return {
      title: PAGE_TITLES[pathname],
      description: PAGE_DESCRIPTIONS[pathname],
    };
  }

  const match = Object.entries(PAGE_TITLES).find(([path]) => pathname.startsWith(`${path}/`));
  return {
    title: match?.[1] ?? 'AturCuan',
  };
}

export default function MobileDashboardHeader({
  pathname,
  onMenuClick,
}: {
  pathname: string;
  onMenuClick: () => void;
}) {
  const searchParams = useSearchParams();
  const meta = getPageMeta(pathname, searchParams.get('tab'));

  return (
    <>
      <header className="desktop-dashboard-header">
        <div className={`desktop-dashboard-header-copy${meta.description ? ' has-description' : ''}`}>
          {meta.eyebrow ? <span>{meta.eyebrow}</span> : null}
          <h1>{meta.title}</h1>
          {meta.description ? <p>{meta.description}</p> : null}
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
          {meta.eyebrow ? <span className="mobile-header-eyebrow">{meta.eyebrow}</span> : null}
          <h1 className="mobile-header-title">{meta.title}</h1>
        </div>
        <div className="mobile-header-brand" aria-hidden="true">
          <BrandLogo variant="mark" size={24} />
        </div>
      </header>
    </>
  );
}
