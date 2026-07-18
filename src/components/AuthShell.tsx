'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  FileText,
  PieChart,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import LandingThemeFab from '@/components/LandingThemeFab';

const BENEFITS = [
  {
    icon: Wallet,
    title: 'Pencatatan cepat',
    text: 'Masuk dan keluar dalam beberapa klik.',
  },
  {
    icon: PieChart,
    title: 'Alokasi otomatis',
    text: 'Dana terbagi tanpa hitung manual.',
  },
  {
    icon: Building2,
    title: 'Multi rekening',
    text: 'Kas, bank, dan e-wallet terpantau.',
  },
  {
    icon: FileText,
    title: 'Laporan instan',
    text: 'Ringkasan selalu siap saat dibutuhkan.',
  },
] as const;

export default function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-shell">
      <LandingThemeFab />

      <aside className="auth-shell-brand" aria-hidden={false}>
        <div className="auth-shell-brand-orb auth-shell-brand-orb--one" aria-hidden />
        <div className="auth-shell-brand-orb auth-shell-brand-orb--two" aria-hidden />
        <div className="auth-shell-brand-inner">
          <Link href="/" className="auth-shell-brand-logo">
            <BrandLogo size={40} />
            <span>
              Atur<span>Cuan</span>
            </span>
          </Link>

          <div className="auth-shell-brand-copy">
            <span className="auth-shell-brand-eyebrow">Keuangan tanpa hitung manual</span>
            <h2>
              Catat sekali.
              <span> Dana langsung terbagi.</span>
            </h2>
            <p>
              Setiap transaksi langsung masuk ke alokasi yang Anda tentukan—lebih rapi, lebih cepat, dan
              mudah dipantau.
            </p>
          </div>

          <div className="auth-shell-allocation" aria-label="Contoh alokasi dana otomatis">
            <div className="auth-shell-allocation-head">
              <div>
                <span>Transaksi masuk</span>
                <strong>Penjualan hari ini</strong>
              </div>
              <strong className="auth-shell-allocation-income">+Rp 5.000.000</strong>
            </div>
            <div className="auth-shell-allocation-arrow" aria-hidden>
              <span />
              <ArrowRight size={15} />
              <em>dialokasikan otomatis</em>
            </div>
            <div className="auth-shell-allocation-grid">
              <div>
                <span>Operasional</span>
                <strong>50%</strong>
                <i style={{ width: '50%' }} />
                <small>Rp 2.500.000</small>
              </div>
              <div>
                <span>Tabungan</span>
                <strong>30%</strong>
                <i style={{ width: '30%' }} />
                <small>Rp 1.500.000</small>
              </div>
              <div>
                <span>Cadangan</span>
                <strong>20%</strong>
                <i style={{ width: '20%' }} />
                <small>Rp 1.000.000</small>
              </div>
            </div>
          </div>

          <ul className="auth-shell-benefits">
            {BENEFITS.map(({ icon: Icon, title: benefitTitle, text }) => (
              <li key={benefitTitle}>
                <span className="auth-shell-benefit-icon" aria-hidden>
                  <Icon size={18} />
                </span>
                <div>
                  <strong>{benefitTitle}</strong>
                  <span>{text}</span>
                </div>
              </li>
            ))}
          </ul>

          <div className="auth-shell-brand-footer">
            <div className="auth-shell-secure">
              <ShieldCheck size={16} aria-hidden />
              <span>Data terenkripsi &amp; terisolasi per workspace</span>
            </div>
            <span>Mulai gratis, tanpa kartu kredit</span>
          </div>
        </div>
      </aside>

      <main className="auth-shell-form">
        <div className="auth-shell-form-inner">
          <div className="auth-shell-mobile-brand">
            <BrandLogo size={36} />
            <div>
              <strong>
                Atur<span>Cuan</span>
              </strong>
              <p>Keuangan usaha &amp; pribadi, lebih rapi</p>
            </div>
          </div>

          <Link href="/" className="auth-shell-back">
            <ArrowLeft size={16} aria-hidden />
            Kembali ke beranda
          </Link>

          <header className="auth-shell-heading">
            <h1>{title}</h1>
            {subtitle ? <p>{subtitle}</p> : null}
          </header>

          {children}
        </div>
      </main>
    </div>
  );
}
