import Link from 'next/link';
import { LayoutDashboard, PieChart, FileText, Users, Wallet, Download, ArrowRight } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import BrandLogo from '@/components/BrandLogo';

export default function LandingPage() {
  return (
    <div className="landing-page">
      <nav className="landing-nav">
        <div className="landing-nav-brand">
          <BrandLogo size={36} />
          <span className="landing-nav-brand-name">
            Atur<span className="landing-nav-brand-accent">Cuan.com</span>
          </span>
        </div>
        <div className="landing-nav-links">
          <ThemeToggle compact />
          <Link href="/login" className="btn btn-ghost">Masuk</Link>
          <Link href="/register" className="btn btn-primary">Daftar Gratis</Link>
        </div>
      </nav>

      <section className="hero-section">
        <div className="hero-badge">
          ✨ Platform Keuangan UMKM #1 di Indonesia
        </div>
        <h1 className="hero-title">
          Kelola Keuangan UMKM Anda dengan <span className="gradient-text">Lebih Cerdas</span>
        </h1>
        <p className="hero-description">
          AturCuan membantu Anda melacak omzet, mengontrol pengeluaran, mengatur alokasi dana otomatis, dan menghasilkan laporan keuangan profesional dalam hitungan detik.
        </p>
        <div className="hero-buttons">
          <Link href="/register" className="btn btn-primary btn-lg">
            Mulai Gratis <ArrowRight size={20} />
          </Link>
          <Link href="/login" className="btn btn-secondary btn-lg">
            Lihat Demo
          </Link>
        </div>
        
        <div className="hero-preview">
          {/* Ini simulasi gambar dashboard */}
          <div style={{ height: '400px', background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tertiary)' }}>
            <LayoutDashboard size={48} style={{ opacity: 0.2 }} />
          </div>
        </div>
      </section>

      <section className="features-section">
        <h2>Fitur Lengkap untuk Bisnis Anda</h2>
        <p className="section-subtitle">Semua alat yang Anda butuhkan untuk mengembangkan usaha dengan data yang akurat.</p>
        
        <div className="features-grid">
          <div className="glass-card feature-card">
            <div className="feature-icon" style={{ background: 'var(--emerald-bg)', color: 'var(--emerald)' }}>
              <LayoutDashboard size={24} />
            </div>
            <h3>Dashboard Analitik</h3>
            <p>Pantau arus kas, profitabilitas, dan metrik penting lainnya dalam satu tampilan dashboard interaktif secara real-time.</p>
          </div>

          <div className="glass-card feature-card">
            <div className="feature-icon" style={{ background: 'var(--blue-bg)', color: 'var(--blue)' }}>
              <PieChart size={24} />
            </div>
            <h3>Alokasi Dana Cerdas</h3>
            <p>Tetapkan persentase budget operasional, gaji, hingga margin profit. Sistem akan otomatis memperingatkan jika over-budget.</p>
          </div>

          <div className="glass-card feature-card">
            <div className="feature-icon" style={{ background: 'var(--purple-bg)', color: 'var(--purple)' }}>
              <FileText size={24} />
            </div>
            <h3>Laporan Otomatis</h3>
            <p>Generate Laporan Laba Rugi dan Arus Kas secara otomatis tanpa perlu menyusun rumus Excel yang rumit.</p>
          </div>

          <div className="glass-card feature-card">
            <div className="feature-icon" style={{ background: 'var(--amber-bg)', color: 'var(--amber)' }}>
              <Users size={24} />
            </div>
            <h3>Multi-User & Role</h3>
            <p>Ajak tim Anda berkolaborasi. Atur hak akses untuk Owner, Admin, Staff (pencatat), dan Viewer.</p>
          </div>

          <div className="glass-card feature-card">
            <div className="feature-icon" style={{ background: 'rgba(236,72,153,0.1)', color: 'var(--pink)' }}>
              <Wallet size={24} />
            </div>
            <h3>Pencatatan Mudah</h3>
            <p>Input transaksi pemasukan dan pengeluaran harian dengan cepat melalui antarmuka yang sangat user-friendly.</p>
          </div>

          <div className="glass-card feature-card">
            <div className="feature-icon" style={{ background: 'rgba(6,182,212,0.1)', color: 'var(--cyan)' }}>
              <Download size={24} />
            </div>
            <h3>Export PDF & Excel</h3>
            <p>Unduh laporan bulanan maupun tahunan Anda dalam format PDF atau Excel untuk keperluan perbankan/pajak.</p>
          </div>
        </div>
      </section>

      <section className="features-section" id="pricing">
        <h2>Harga Transparan</h2>
        <p className="section-subtitle">Mulai gratis, upgrade kapan saja sesuai pertumbuhan bisnis Anda.</p>

        <div className="features-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
          <div className="glass-card feature-card">
            <h3>Free</h3>
            <p style={{ fontSize: '2rem', fontWeight: 700, margin: '8px 0 16px' }}>Rp 0</p>
            <ul style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.8, paddingLeft: 18 }}>
              <li>100 transaksi/bulan</li>
              <li>2 rekening · 1 anggota</li>
              <li>4 kategori custom</li>
              <li>3 kantong alokasi</li>
              <li>Transfer antar rekening</li>
            </ul>
            <Link href="/register" className="btn btn-secondary" style={{ width: '100%', marginTop: 16 }}>
              Mulai Gratis
            </Link>
          </div>

          <div className="glass-card feature-card" style={{ border: '1px solid var(--emerald)' }}>
            <div className="hero-badge" style={{ marginBottom: 8 }}>Paling populer</div>
            <h3>Pro</h3>
            <p style={{ fontSize: '2rem', fontWeight: 700, margin: '8px 0 16px' }}>Rp 35.000<span style={{ fontSize: '0.875rem', fontWeight: 400 }}>/bln</span></p>
            <ul style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.8, paddingLeft: 18 }}>
              <li>Transaksi unlimited</li>
              <li>10 rekening · 2 anggota</li>
              <li>5 kantong alokasi</li>
              <li>Export laporan & branding</li>
              <li><strong>Coba gratis 30 hari</strong></li>
            </ul>
            <Link href="/register" className="btn btn-primary" style={{ width: '100%', marginTop: 16 }}>
              Coba Pro Gratis
            </Link>
          </div>

          <div className="glass-card feature-card">
            <h3>Business</h3>
            <p style={{ fontSize: '2rem', fontWeight: 700, margin: '8px 0 16px' }}>Rp 199.000<span style={{ fontSize: '0.875rem', fontWeight: 400 }}>/bln</span></p>
            <ul style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.8, paddingLeft: 18 }}>
              <li>Semua fitur Pro</li>
              <li>Rekening & anggota unlimited</li>
              <li>Kantong alokasi unlimited</li>
              <li>Hingga 3 workspace</li>
              <li>Prioritas support</li>
            </ul>
            <Link href="/register" className="btn btn-secondary" style={{ width: '100%', marginTop: 16 }}>
              Hubungi Sales
            </Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer legal-footer">
        <div className="legal-footer-links">
          <Link href="/terms">Syarat & Ketentuan</Link>
          <Link href="/privacy">Kebijakan Privasi</Link>
          <Link href="/refund">Kebijakan Pengembalian</Link>
          <Link href="/contact">Kontak</Link>
        </div>
        <p style={{ marginTop: 12 }}>© {new Date().getFullYear()} AturCuan. Semua hak dilindungi.</p>
      </footer>
    </div>
  );
}
