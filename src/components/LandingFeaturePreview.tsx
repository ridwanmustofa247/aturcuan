'use client';

import type { ReactNode } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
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

function AppChrome({
  title,
  children,
  compact,
}: {
  title: string;
  children: ReactNode;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="lp-preview">
        <div className="lp-preview-pagehead">
          <div>
            <p className="lp-preview-eyebrow">AturCuan</p>
            <h3>{title}</h3>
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
          <span className="lp-preview-side-logo" />
          <strong>AturCuan</strong>
        </div>
        <nav>
          {[
            'Dashboard',
            'Pemasukan',
            'Pengeluaran',
            'Utang Piutang',
            'Gaji Karyawan',
            'Rekening',
            'Laporan',
          ].map((item) => (
            <span
              key={item}
              className={`lp-preview-side-link${item === title ? ' is-active' : ''}`}
            >
              {item}
            </span>
          ))}
        </nav>
      </aside>
      <div className="lp-preview-main">
        <header className="lp-preview-topbar">
          <div>
            <p className="lp-preview-eyebrow">Workspace · Usaha & Pribadi</p>
            <h3>{title}</h3>
          </div>
          <div className="lp-preview-topbar-actions">
            <span className="lp-preview-chip">Juli 2026</span>
            <span className="lp-preview-avatar">A</span>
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
    <AppChrome title="Transaksi" compact={compact}>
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
    <AppChrome title="Alokasi Dana" compact={compact}>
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

function PreviewBody({ id, compact }: { id: PreviewId; compact?: boolean }) {
  switch (id) {
    case 'transactions':
      return <PreviewTransactions compact={compact} />;
    case 'budget':
      return <PreviewBudget compact={compact} />;
    case 'debts':
      return <PreviewDebts compact={compact} />;
    case 'payroll':
      return <PreviewPayroll compact={compact} />;
    case 'reports':
      return <PreviewReports compact={compact} />;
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
