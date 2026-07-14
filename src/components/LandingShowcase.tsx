'use client';

import { useState } from 'react';
import Image from 'next/image';
import BrandLogo from '@/components/BrandLogo';

const SHOWCASES = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'Pantau kesehatan bisnis dalam satu layar',
    description:
      'Omzet, pengeluaran, laba bersih, dan margin profit tersaji real-time. Tren bulanan dan breakdown kategori membantu Anda ambil keputusan lebih cepat.',
    image: '/images/feature-dashboard.png',
    alt: 'Screenshot dashboard AturCuan dengan logo brand',
  },
  {
    id: 'transactions',
    label: 'Transaksi',
    title: 'Catat pemasukan & pengeluaran tanpa ribet',
    description:
      'Input cepat, filter fleksibel, dan kategori jelas. Semua arus kas terorganisir agar buku keuangan Anda selalu rapi.',
    image: '/images/feature-transactions.png',
    alt: 'Screenshot pencatatan pengeluaran AturCuan',
  },
  {
    id: 'budget',
    label: 'Alokasi Dana',
    title: 'Bagi omzet ke kantong sesuai rencana',
    description:
      'Tetapkan persentase untuk operasional, gaji, tabungan, dan profit. Sistem memberi peringatan otomatis saat alokasi melebihi anggaran.',
    image: '/images/feature-budget.png',
    alt: 'Screenshot alokasi dana dan budget AturCuan',
  },
  {
    id: 'reports',
    label: 'Laporan',
    title: 'Laporan keuangan siap unduh kapan saja',
    description:
      'Laba rugi dan arus kas otomatis tersusun. Export PDF atau Excel untuk bank, pajak, atau evaluasi internal.',
    image: '/images/feature-reports.png',
    alt: 'Screenshot laporan keuangan AturCuan',
  },
] as const;

export default function LandingShowcase() {
  const [active, setActive] = useState(0);
  const current = SHOWCASES[active];

  return (
    <div className="lp-showcase">
      <div className="lp-showcase-copy">
        <p className="lp-section-eyebrow">Fitur inti</p>
        <h2>Semua yang dibutuhkan UMKM untuk mengatur cuan</h2>
        <p className="lp-section-lead">
          Dari pencatatan harian hingga laporan profesional — lihat langsung bagaimana AturCuan bekerja.
        </p>

        <div className="lp-showcase-tabs" role="tablist" aria-label="Fitur produk">
          {SHOWCASES.map((item, index) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active === index}
              className={`lp-showcase-tab${active === index ? ' is-active' : ''}`}
              onClick={() => setActive(index)}
            >
              <span className="lp-showcase-tab-label">{item.label}</span>
              <span className="lp-showcase-tab-title">{item.title}</span>
              <span className="lp-showcase-tab-desc">{item.description}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="lp-showcase-stage" role="tabpanel">
        <div className="lp-window lp-window-glow">
          <div className="lp-window-bar">
            <div className="lp-window-dots" aria-hidden>
              <span />
              <span />
              <span />
            </div>
            <div className="lp-window-brand">
              <BrandLogo size={22} />
              <span>aturcuan.com/{current.id}</span>
            </div>
          </div>
          <div className="lp-window-body">
            <Image
              key={current.image}
              src={current.image}
              alt={current.alt}
              width={1440}
              height={900}
              className="lp-shot"
              priority={active === 0}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
