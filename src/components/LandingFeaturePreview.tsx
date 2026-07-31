'use client';

import type { ReactNode } from 'react';
import {
  ArrowLeft,
  CheckCheck,
  EllipsisVertical,
  Mic,
  Paperclip,
  Phone,
  Search,
  ShieldCheck,
  Smile,
  Video,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import BrandLogo from '@/components/BrandLogo';
import type { LandingPreviewId } from '@/lib/landing-feature-previews';

type PreviewId = LandingPreviewId;

const MONTHLY_TREND = [
  { month: 'Feb', income: 7.2, expense: 5.4, profit: 1.8 },
  { month: 'Mar', income: 8.5, expense: 5.9, profit: 2.6 },
  { month: 'Apr', income: 7.9, expense: 6.2, profit: 1.7 },
  { month: 'Mei', income: 10.1, expense: 6.8, profit: 3.3 },
  { month: 'Jun', income: 11.1, expense: 8.1, profit: 3 },
  { month: 'Jul', income: 12.45, expense: 7.82, profit: 4.63 },
] as const;

const PREVIEW_NAV_GROUPS = [
  {
    label: 'Utama',
    items: [
      'Dashboard',
      'Pemasukan',
      'Pengeluaran',
      'Invoice & Penjualan',
      'Utang Piutang',
      'Gaji Karyawan',
      'Rekening & Kantong',
    ],
  },
  {
    label: 'Analisis',
    items: ['Laporan', 'Marketplace', 'WhatsApp'],
  },
] as const;

function AppChrome({
  title,
  children,
  compact,
  activeNav = title,
}: {
  title: string;
  children: ReactNode;
  compact?: boolean;
  activeNav?: string;
}) {
  if (compact) {
    return (
      <div className="lp-preview">
        <div className="lp-preview-pagehead">
          <div className="lp-preview-compact-brand">
            <BrandLogo variant="mark" size={28} className="lp-preview-compact-logo" />
            <div>
              <p className="lp-preview-eyebrow">AturCuan · Ruang Rasa</p>
              <h3>{title}</h3>
            </div>
          </div>
          <span className="lp-preview-chip">Live preview</span>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="lp-preview lp-preview--app">
      <aside className="lp-preview-side" aria-hidden>
        <div className="lp-preview-side-brand">
          <BrandLogo variant="wordmark" size={17} className="lp-preview-side-wordmark" />
        </div>
        <div className="lp-preview-workspace">
          <BrandLogo variant="mark" size={22} className="lp-preview-workspace-logo" />
          <span>
            <small>Workspace bisnis</small>
            <strong>Ruang Rasa</strong>
          </span>
          <em>PRO</em>
        </div>
        <nav aria-label="Menu preview">
          {PREVIEW_NAV_GROUPS.map((group) => (
            <div className="lp-preview-nav-group" key={group.label}>
              <span className="lp-preview-nav-label">{group.label}</span>
              {group.items.map((item) => (
                <span
                  key={item}
                  className={`lp-preview-side-link${item === activeNav ? ' is-active' : ''}`}
                >
                  <i aria-hidden />
                  {item}
                </span>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="lp-preview-main">
        <header className="lp-preview-topbar">
          <div>
            <p className="lp-preview-eyebrow">Ruang Rasa · Workspace Bisnis</p>
            <h3>{title}</h3>
          </div>
          <div className="lp-preview-topbar-actions">
            <span className="lp-preview-search-mini">Cari data…</span>
            <span className="lp-preview-chip">Juli 2026</span>
            <span className="lp-preview-avatar">RR</span>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  change,
  tone,
}: {
  label: string;
  value: string;
  change?: string;
  tone?: 'up' | 'down' | 'blue' | 'neutral';
}) {
  return (
    <div className={`lp-preview-statcard is-${tone || 'neutral'}`}>
      <span className="lp-preview-statcard-label">{label}</span>
      <strong className="lp-preview-statcard-value">{value}</strong>
      {change ? <span className="lp-preview-statcard-change">{change}</span> : null}
    </div>
  );
}

function PreviewDashboard({ compact }: { compact?: boolean }) {
  return (
    <AppChrome title="Dashboard" compact={compact}>
      <div className="lp-preview-stats lp-preview-stats--4">
        <StatCard label="Total Pemasukan" value="Rp 12.450.000" change="+12,4% vs Juni" tone="up" />
        <StatCard label="Total Pengeluaran" value="Rp 7.820.000" change="−4,1% vs Juni" tone="down" />
        <StatCard label="Selisih" value="Rp 4.630.000" change="+18,2% vs Juni" tone="blue" />
        <StatCard label="Margin" value="37,2%" change="Dari total pemasukan" tone="neutral" />
      </div>

      <div className="lp-preview-split">
        <div className="lp-preview-panel">
          <div className="lp-preview-panel-head">
            <strong>Tren bulanan</strong>
            <span>6 bulan · 3 metrik</span>
          </div>
          <div className="lp-preview-linechart" aria-label="Grafik tren pemasukan, pengeluaran, dan selisih enam bulan">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={MONTHLY_TREND} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="month"
                  stroke="var(--text-secondary)"
                  fontSize={9}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="var(--text-secondary)"
                  fontSize={9}
                  tickLine={false}
                  axisLine={false}
                  width={44}
                  tickFormatter={(value: number) => `Rp${value}jt`}
                />
                <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 9, paddingTop: 5 }} />
                <Line
                  type="monotone"
                  dataKey="income"
                  name="Pemasukan"
                  stroke="var(--emerald)"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: 'var(--bg-primary)', strokeWidth: 1.5 }}
                  activeDot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="expense"
                  name="Pengeluaran"
                  stroke="var(--rose)"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: 'var(--bg-primary)', strokeWidth: 1.5 }}
                  activeDot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="profit"
                  name="Selisih"
                  stroke="var(--blue)"
                  strokeWidth={2.5}
                  dot={{ r: 2.5, fill: 'var(--bg-primary)', strokeWidth: 1.5 }}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lp-preview-panel">
          <div className="lp-preview-panel-head">
            <strong>Saldo rekening</strong>
            <span>3 aktif</span>
          </div>
          <div className="lp-preview-rows">
            <div>
              <div>
                <strong className="lp-preview-row-title">BCA Usaha</strong>
                <span className="lp-preview-row-meta">Bank</span>
              </div>
              <strong>Rp 18.240.000</strong>
            </div>
            <div>
              <div>
                <strong className="lp-preview-row-title">Kas Toko</strong>
                <span className="lp-preview-row-meta">Tunai</span>
              </div>
              <strong>Rp 2.150.000</strong>
            </div>
            <div>
              <div>
                <strong className="lp-preview-row-title">Tabungan Darurat</strong>
                <span className="lp-preview-row-meta">E-wallet</span>
              </div>
              <strong className="is-up">Rp 6.800.000</strong>
            </div>
          </div>
        </div>
      </div>
    </AppChrome>
  );
}

function PreviewTransactions({ compact }: { compact?: boolean }) {
  const rows = [
    { date: '18 Jul', name: 'Omzet harian', cat: 'Penjualan', account: 'Kas Toko', amount: '+Rp 2.150.000', up: true },
    { date: '17 Jul', name: 'Transfer gaji', cat: 'Gaji / Penghasilan', account: 'BCA Usaha', amount: '+Rp 8.500.000', up: true },
    { date: '16 Jul', name: 'Belanja stok', cat: 'Operasional', account: 'BCA Usaha', amount: '−Rp 1.250.000', up: false },
    { date: '15 Jul', name: 'Bayar listrik', cat: 'Tagihan Rumah', account: 'E-wallet', amount: '−Rp 320.000', up: false },
    { date: '14 Jul', name: 'Setor tabungan', cat: 'Transfer', account: 'Tabungan', amount: '−Rp 500.000', up: false },
    { date: '13 Jul', name: 'Jasa freelance', cat: 'Pendapatan Lain', account: 'BCA Usaha', amount: '+Rp 1.800.000', up: true },
  ];
  const visible = compact ? rows.slice(0, 4) : rows;

  return (
    <AppChrome title="Arus Kas" activeNav="Pemasukan" compact={compact}>
      <div className="lp-preview-toolbar">
        <span className="lp-preview-search">Cari transaksi…</span>
        <span className="lp-preview-pill is-active">Semua</span>
        <span className="lp-preview-pill">Pemasukan</span>
        <span className="lp-preview-pill">Pengeluaran</span>
        <span className="lp-preview-btn">+ Tambah</span>
      </div>
      <div className="lp-preview-datatable" aria-hidden>
        <div className="lp-preview-datatable-head">
          <span>Tanggal</span>
          <span>Keterangan</span>
          <span>Rekening</span>
          <span>Jumlah</span>
        </div>
        {visible.map((r) => (
          <div key={`${r.date}-${r.name}`} className="lp-preview-datatable-row">
            <span>{r.date}</span>
            <span>
              <strong>{r.name}</strong>
              <em>{r.cat}</em>
            </span>
            <span>{r.account}</span>
            <span className={r.up ? 'is-up' : 'is-down'}>{r.amount}</span>
          </div>
        ))}
      </div>
      <div className="lp-preview-context-row">
        <span>Menampilkan {visible.length} dari 128 transaksi</span>
        <strong>Saldo berjalan Rp 27.190.000</strong>
      </div>
    </AppChrome>
  );
}

function PreviewBudget({ compact }: { compact?: boolean }) {
  const pockets = [
    { name: 'Tabungan', plan: '30%', used: 'Rp 2.100.000', left: 'Rp 900.000', pct: 70, tone: 'up' as const },
    { name: 'Operasional', plan: '40%', used: 'Rp 3.400.000', left: 'Rp 600.000', pct: 85, tone: 'neutral' as const },
    { name: 'Belanja', plan: '20%', used: 'Rp 1.760.000', left: 'Rp 40.000', pct: 98, tone: 'down' as const },
    { name: 'Darurat', plan: '10%', used: 'Rp 420.000', left: 'Rp 580.000', pct: 42, tone: 'up' as const },
  ];
  const visible = compact ? pockets.slice(0, 3) : pockets;

  return (
    <AppChrome title="Rekening & Kantong" compact={compact}>
      <div className="lp-preview-stats lp-preview-stats--3">
        <StatCard label="Dana dialokasi" value="Rp 10.000.000" tone="blue" />
        <StatCard label="Sudah terpakai" value="Rp 7.680.000" tone="down" />
        <StatCard label="Sisa kantong" value="Rp 2.120.000" tone="up" />
      </div>
      <div className="lp-preview-pocket-grid">
        {visible.map((p) => (
          <div key={p.name} className="lp-preview-pocket">
            <div className="lp-preview-pocket-head">
              <strong>{p.name}</strong>
              <span>Rencana {p.plan}</span>
            </div>
            <div className="lp-preview-bar-track">
              <i className={`lp-preview-bar-fill is-${p.tone}`} style={{ width: `${p.pct}%` }} />
            </div>
            <div className="lp-preview-pocket-meta">
              <span>Terpakai {p.used}</span>
              <span>Sisa {p.left}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="lp-preview-insight">
        <span>Rekomendasi</span>
        <p>Kantong Belanja hampir penuh. Pindahkan Rp 250.000 dari Operasional agar alokasi tetap sehat.</p>
      </div>
    </AppChrome>
  );
}

function PreviewInvoicing({ compact }: { compact?: boolean }) {
  const invoices = [
    {
      number: 'INV-0726-018',
      customer: 'Kopi Senja',
      due: '24 Jul',
      amount: 'Rp 2.850.000',
      status: 'Lunas',
      tone: 'up' as const,
    },
    {
      number: 'INV-0726-017',
      customer: 'Toko Berkah',
      due: '26 Jul',
      amount: 'Rp 1.475.000',
      status: 'Sebagian',
      tone: 'blue' as const,
    },
    {
      number: 'INV-0726-016',
      customer: 'Dapur Nona',
      due: '20 Jul',
      amount: 'Rp 925.000',
      status: 'Jatuh tempo',
      tone: 'down' as const,
    },
  ];
  const visible = compact ? invoices.slice(0, 2) : invoices;

  return (
    <AppChrome title="Invoice & Penjualan" compact={compact}>
      <div className="lp-preview-toolbar">
        <span className="lp-preview-pill is-active">Invoice</span>
        <span className="lp-preview-pill">Pelanggan</span>
        <span className="lp-preview-pill">Produk</span>
        <span className="lp-preview-pill">Inventori</span>
        <span className="lp-preview-btn">+ Buat invoice</span>
      </div>
      <div className="lp-preview-stats lp-preview-stats--4">
        <StatCard label="Penjualan Juli" value="Rp 18.620.000" change="12 invoice" tone="up" />
        <StatCard label="Sudah dibayar" value="Rp 14.170.000" change="76% tertagih" tone="blue" />
        <StatCard label="Belum dibayar" value="Rp 4.450.000" change="3 pelanggan" tone="down" />
        <StatCard label="Nilai inventori" value="Rp 32.800.000" change="84 produk" tone="neutral" />
      </div>
      <div className="lp-preview-datatable lp-preview-datatable--invoice" aria-label="Contoh daftar invoice">
        <div className="lp-preview-datatable-head">
          <span>Invoice</span>
          <span>Pelanggan</span>
          <span>Jatuh tempo</span>
          <span>Total</span>
          <span>Status</span>
        </div>
        {visible.map((invoice) => (
          <div key={invoice.number} className="lp-preview-datatable-row">
            <span>
              <strong>{invoice.number}</strong>
              <em>Penjualan</em>
            </span>
            <span>{invoice.customer}</span>
            <span>{invoice.due}</span>
            <span>{invoice.amount}</span>
            <span className={`lp-preview-badge is-${invoice.tone}`}>{invoice.status}</span>
          </div>
        ))}
      </div>
      <div className="lp-preview-stock-alert">
        <span className="lp-preview-stock-icon">!</span>
        <div>
          <strong>3 produk perlu restock</strong>
          <p>Kopi Arabika 250 g tersisa 4 · Sirup Vanilla tersisa 2</p>
        </div>
        <span className="lp-preview-chip">Lihat inventori</span>
      </div>
    </AppChrome>
  );
}

function PreviewDebts({ compact }: { compact?: boolean }) {
  const rows = [
    {
      name: 'Rina Wijaya',
      type: 'Piutang',
      due: '22 Jul 2026',
      paid: 'Rp 500.000',
      left: 'Rp 1.000.000',
      pct: 33,
      tone: 'up' as const,
    },
    {
      name: 'Supplier Makmur',
      type: 'Utang',
      due: 'Cicilan 3/6',
      paid: 'Rp 1.200.000',
      left: 'Rp 2.400.000',
      pct: 33,
      tone: 'down' as const,
    },
    {
      name: 'Toko Budi',
      type: 'Piutang',
      due: 'Lunas sebagian',
      paid: 'Rp 1.250.000',
      left: 'Rp 750.000',
      pct: 62,
      tone: 'up' as const,
    },
    {
      name: 'Pinjaman bank',
      type: 'Utang',
      due: '05 Agu 2026',
      paid: 'Rp 3.000.000',
      left: 'Rp 9.000.000',
      pct: 25,
      tone: 'down' as const,
    },
  ];
  const visible = compact ? rows.slice(0, 3) : rows;

  return (
    <AppChrome title="Utang Piutang" compact={compact}>
      <div className="lp-preview-stats lp-preview-stats--3">
        <StatCard label="Sisa piutang" value="Rp 1.750.000" tone="up" />
        <StatCard label="Sisa utang" value="Rp 11.400.000" tone="down" />
        <StatCard label="Jatuh tempo 7 hari" value="2 item" tone="blue" />
      </div>
      <div className="lp-preview-toolbar">
        <span className="lp-preview-pill is-active">Semua</span>
        <span className="lp-preview-pill">Piutang</span>
        <span className="lp-preview-pill">Utang</span>
        <span className="lp-preview-btn">+ Catat baru</span>
      </div>
      <div className="lp-preview-debt-list">
        {visible.map((r) => (
          <div key={r.name} className="lp-preview-debt-card">
            <div className="lp-preview-debt-top">
              <div>
                <strong>{r.name}</strong>
                <span className={`lp-preview-badge is-${r.tone}`}>{r.type}</span>
              </div>
              <strong className={r.tone === 'up' ? 'is-up' : 'is-down'}>{r.left}</strong>
            </div>
            <div className="lp-preview-bar-track">
              <i className={`lp-preview-bar-fill is-${r.tone}`} style={{ width: `${r.pct}%` }} />
            </div>
            <div className="lp-preview-debt-meta">
              <span>{r.due}</span>
              <span>Terbayar {r.paid}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="lp-preview-context-row">
        <span>Jatuh tempo terdekat · Rina Wijaya, 22 Jul</span>
        <strong className="is-down">Rp 1.000.000 tersisa</strong>
      </div>
    </AppChrome>
  );
}

function PreviewPayroll({ compact }: { compact?: boolean }) {
  const days = compact
    ? ['01', '02', '03', '04', '05', '06', '07']
    : ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14'];
  const marks = compact
    ? ['H', 'H', 'T', 'H', '·', 'H', 'A']
    : ['H', 'H', 'T', 'H', '·', 'H', 'A', 'H', 'H', 'H', 'T', '·', 'H', 'H'];

  return (
    <AppChrome title="Gaji Karyawan" compact={compact}>
      <div className="lp-preview-toolbar">
        <span className="lp-preview-pill">Karyawan</span>
        <span className="lp-preview-pill is-active">Absensi</span>
        <span className="lp-preview-pill">Gajian</span>
        <span className="lp-preview-chip">Juli 2026</span>
      </div>

      <div className="lp-preview-panel">
        <div className="lp-preview-panel-head">
          <strong>Siti Aminah · Bulanan</strong>
          <span>Hadir 20 · Telat 2 · Absen 1</span>
        </div>
        <div className="lp-preview-att-grid" aria-hidden>
          {days.map((d, i) => (
            <div key={d} className={`lp-preview-att-cell${marks[i] === 'A' ? ' is-absent' : marks[i] === 'T' ? ' is-late' : marks[i] === 'H' ? ' is-present' : ''}`}>
              <em>{d}</em>
              <strong>{marks[i]}</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="lp-preview-datatable" aria-hidden>
        <div className="lp-preview-datatable-head lp-preview-datatable-head--payroll">
          <span>Karyawan</span>
          <span>Rate</span>
          <span>Hadir</span>
          <span>Netto</span>
        </div>
        <div className="lp-preview-datatable-row lp-preview-datatable-row--payroll">
          <span>
            <strong>Siti Aminah</strong>
            <em>Kasir</em>
          </span>
          <span>Bulanan</span>
          <span>20 hari</span>
          <span className="is-up">Rp 4.500.000</span>
        </div>
        <div className="lp-preview-datatable-row lp-preview-datatable-row--payroll">
          <span>
            <strong>Budi Santoso</strong>
            <em>Staff gudang</em>
          </span>
          <span>Harian</span>
          <span>18 hari</span>
          <span className="is-up">Rp 2.700.000</span>
        </div>
        {!compact ? (
          <>
            <div className="lp-preview-datatable-row lp-preview-datatable-row--payroll">
              <span>
                <strong>Rina Wijaya</strong>
                <em>Admin</em>
              </span>
              <span>Bulanan</span>
              <span>21 hari</span>
              <span className="is-up">Rp 4.200.000</span>
            </div>
            <div className="lp-preview-datatable-row lp-preview-datatable-row--payroll is-summary">
              <span>
                <strong>Draft gajian Juli</strong>
                <em>Siap dibayar · 3 karyawan</em>
              </span>
              <span />
              <span />
              <span className="is-up">Rp 11.400.000</span>
            </div>
          </>
        ) : null}
      </div>
    </AppChrome>
  );
}

function PreviewMarketplace({ compact }: { compact?: boolean }) {
  const products = [
    { name: 'Kopi Arabika 250 g', channel: 'Shopee', sold: '48 terjual', revenue: 'Rp 4.560.000', profit: 'Rp 1.824.000' },
    { name: 'Cold Brew 1 L', channel: 'TikTok Shop', sold: '31 terjual', revenue: 'Rp 2.790.000', profit: 'Rp 976.500' },
    { name: 'Paket Hemat Bertiga', channel: 'Shopee', sold: '22 terjual', revenue: 'Rp 2.420.000', profit: 'Rp 847.000' },
  ];
  const visible = compact ? products.slice(0, 2) : products;

  return (
    <AppChrome title="Marketplace" compact={compact}>
      <div className="lp-preview-toolbar">
        <span className="lp-preview-pill is-active">Ringkasan</span>
        <span className="lp-preview-pill">Produk</span>
        <span className="lp-preview-pill">Pesanan</span>
        <span className="lp-preview-channel is-shopee">Shopee · Aktif</span>
        <span className="lp-preview-channel is-tiktok">TikTok Shop · Aktif</span>
      </div>
      <div className="lp-preview-stats lp-preview-stats--4">
        <StatCard label="GMV" value="Rp 24.680.000" change="+18,7% periode lalu" tone="up" />
        <StatCard label="Biaya platform" value="Rp 3.210.000" change="13% dari GMV" tone="down" />
        <StatCard label="Pesanan" value="186" change="172 selesai" tone="blue" />
        <StatCard label="Laba bersih" value="Rp 8.420.000" change="Margin 34,1%" tone="up" />
      </div>
      <div className="lp-preview-market-grid">
        <div className="lp-preview-panel">
          <div className="lp-preview-panel-head">
            <strong>Produk terlaris</strong>
            <span>Urut laba terbesar</span>
          </div>
          <div className="lp-preview-product-list">
            {visible.map((product, index) => (
              <div key={product.name}>
                <span className="lp-preview-product-rank">{index + 1}</span>
                <div>
                  <strong>{product.name}</strong>
                  <span>{product.channel} · {product.sold}</span>
                </div>
                <div>
                  <strong>{product.revenue}</strong>
                  <span className="is-up">Laba {product.profit}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="lp-preview-panel lp-preview-profit-panel">
          <div className="lp-preview-panel-head">
            <strong>Komposisi pendapatan</strong>
            <span>Juli 2026</span>
          </div>
          <div className="lp-preview-profit-ring" aria-label="Laba bersih 34,1 persen">
            <span>
              <strong>34,1%</strong>
              <small>margin bersih</small>
            </span>
          </div>
          <div className="lp-preview-profit-legend">
            <span><i className="is-up" /> Laba bersih</span>
            <span><i className="is-blue" /> Modal produk</span>
            <span><i className="is-down" /> Biaya platform</span>
          </div>
        </div>
      </div>
      <div className="lp-preview-context-row">
        <span>Terakhir disinkronkan 2 menit lalu</span>
        <strong className="is-up">2 toko tersinkron</strong>
      </div>
    </AppChrome>
  );
}

function PreviewReports({ compact }: { compact?: boolean }) {
  return (
    <AppChrome title="Laporan" compact={compact}>
      <div className="lp-preview-toolbar">
        <span className="lp-preview-chip">1–31 Juli 2026</span>
        <span className="lp-preview-pill is-active">Ringkasan</span>
        <span className="lp-preview-pill">Arus kas</span>
        <span className="lp-preview-btn">Export PDF</span>
        <span className="lp-preview-btn is-ghost">Excel</span>
      </div>
      <div className="lp-preview-stats lp-preview-stats--3">
        <StatCard label="Pemasukan" value="Rp 12.450.000" tone="up" />
        <StatCard label="Pengeluaran" value="Rp 7.820.000" tone="down" />
        <StatCard label="Selisih" value="Rp 4.630.000" tone="blue" />
      </div>
      <div className="lp-preview-table" aria-hidden>
        <div className="lp-preview-table-head">
          <span>Pos</span>
          <span>Jumlah</span>
        </div>
        <div>
          <span>Penjualan / Omzet</span>
          <span className="is-up">Rp 9.200.000</span>
        </div>
        <div>
          <span>Gaji / Penghasilan</span>
          <span className="is-up">Rp 3.250.000</span>
        </div>
        <div>
          <span>Operasional usaha</span>
          <span className="is-down">Rp 4.180.000</span>
        </div>
        <div>
          <span>Belanja & kebutuhan</span>
          <span className="is-down">Rp 2.140.000</span>
        </div>
        {!compact ? (
          <div>
            <span>Setoran tabungan</span>
            <span className="is-down">Rp 1.500.000</span>
          </div>
        ) : null}
        <div className="is-total">
          <span>Selisih periode</span>
          <span className="is-up">Rp 4.630.000</span>
        </div>
      </div>
      <div className="lp-preview-report-foot">
        <div>
          <span>Margin periode</span>
          <strong>37,2%</strong>
        </div>
        <div>
          <span>Kategori terbesar</span>
          <strong>Operasional · 53%</strong>
        </div>
        <div>
          <span>Status laporan</span>
          <strong className="is-up">Siap diunduh</strong>
        </div>
      </div>
    </AppChrome>
  );
}

function PreviewWhatsApp({ compact }: { compact?: boolean }) {
  return (
    <div className={`lp-wa-demo${compact ? ' is-compact' : ''}`}>
      <div className="lp-wa-phone">
        <div className="lp-wa-statusbar" aria-hidden>
          <strong>10.24</strong>
          <span>● ● ● 4G&nbsp;&nbsp;84%</span>
        </div>

        <header className="lp-wa-header">
          <ArrowLeft size={17} aria-hidden />
          <span className="lp-wa-avatar">
            <BrandLogo variant="mark" size={25} />
          </span>
          <span className="lp-wa-contact">
            <strong>AturCuan Assistant</strong>
            <small>online</small>
          </span>
          <Video size={17} aria-hidden />
          <Phone size={16} aria-hidden />
          <EllipsisVertical size={17} aria-hidden />
        </header>

        <div className="lp-wa-chat" aria-label="Contoh percakapan WhatsApp dengan AturCuan">
          <span className="lp-wa-encryption">
            <ShieldCheck size={11} aria-hidden />
            Pesan terenkripsi secara end-to-end
          </span>
          <span className="lp-wa-day">Hari ini</span>

          <div className="lp-wa-bubble is-incoming">
            Halo! Kirim transaksi seperti chat biasa. Saya bantu mencatatnya ke AturCuan.
            <small>10.23</small>
          </div>

          <div className="lp-wa-bubble is-outgoing">
            Catat penjualan kopi hari ini 850 ribu masuk ke BCA Usaha
            <small>
              10.24 <CheckCheck size={12} aria-label="Terkirim dan dibaca" />
            </small>
          </div>

          <div className="lp-wa-bubble is-incoming lp-wa-transaction">
            <strong>Konfirmasi transaksi</strong>
            <div className="lp-wa-transaction-grid">
              <span><small>Jenis</small><strong>Pemasukan</strong></span>
              <span><small>Jumlah</small><strong>Rp 850.000</strong></span>
              <span><small>Kategori</small><strong>Penjualan</strong></span>
              <span><small>Rekening</small><strong>BCA Usaha</strong></span>
            </div>
            <div className="lp-wa-transaction-actions">
              <strong>Simpan</strong>
              <span>Ubah</span>
            </div>
            <small>10.24</small>
          </div>

          <div className="lp-wa-bubble is-incoming is-success">
            <strong>✓ Transaksi berhasil disimpan</strong>
            <span>Saldo BCA Usaha sekarang Rp 19.090.000.</span>
            <small>10.24</small>
          </div>
        </div>

        <footer className="lp-wa-composer">
          <div>
            <Smile size={17} aria-hidden />
            <span>Pesan</span>
            <Paperclip size={16} aria-hidden />
          </div>
          <strong>
            <Mic size={16} aria-hidden />
          </strong>
        </footer>
      </div>

      {!compact ? (
        <aside className="lp-wa-notes">
          <span className="lp-wa-notes-eyebrow">Asisten WhatsApp</span>
          <h3>Catat cukup lewat chat.</h3>
          <p>Bahasa sehari-hari otomatis diubah menjadi transaksi yang siap dikonfirmasi.</p>
          <div className="lp-wa-note-list">
            <div>
              <span>01</span>
              <p><strong>Ketik transaksi</strong><small>Tak perlu format khusus</small></p>
            </div>
            <div>
              <span>02</span>
              <p><strong>Periksa detail</strong><small>Konfirmasi sebelum disimpan</small></p>
            </div>
            <div>
              <span>03</span>
              <p><strong>Langsung tersinkron</strong><small>Dashboard terbarui otomatis</small></p>
            </div>
          </div>
          <div className="lp-wa-connected">
            <BrandLogo variant="mark" size={24} />
            <span>
              <small>Terhubung ke</small>
              <strong>AturCuan</strong>
            </span>
            <Search size={15} aria-hidden />
          </div>
        </aside>
      ) : null}
    </div>
  );
}

function PreviewBody({ id, compact }: { id: PreviewId; compact?: boolean }) {
  switch (id) {
    case 'transactions':
      return <PreviewTransactions compact={compact} />;
    case 'budget':
      return <PreviewBudget compact={compact} />;
    case 'invoicing':
      return <PreviewInvoicing compact={compact} />;
    case 'debts':
      return <PreviewDebts compact={compact} />;
    case 'payroll':
      return <PreviewPayroll compact={compact} />;
    case 'marketplace':
      return <PreviewMarketplace compact={compact} />;
    case 'reports':
      return <PreviewReports compact={compact} />;
    case 'whatsapp':
      return <PreviewWhatsApp compact={compact} />;
    default:
      return <PreviewDashboard compact={compact} />;
  }
}

export default function LandingFeaturePreview({
  id,
  compact = false,
}: {
  id: PreviewId;
  compact?: boolean;
}) {
  return (
    <div className={`lp-preview-shell${compact ? ' is-compact' : ''}`} data-preview={id}>
      <PreviewBody id={id} compact={compact} />
    </div>
  );
}

export type { PreviewId };
