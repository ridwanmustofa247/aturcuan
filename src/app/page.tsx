import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowRight,
  Check,
  LayoutDashboard,
  PieChart,
  FileText,
  Wallet,
  Users,
  Download,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import LandingShowcase from '@/components/LandingShowcase';
import LandingThemeFab from '@/components/LandingThemeFab';
import { siteConfig } from '@/lib/site-config';
import { PLAN_PRICES_IDR } from '@/lib/subscription/types';

const STEPS = [
  {
    step: '01',
    title: 'Daftar & siapkan workspace',
    text: 'Buat akun dalam hitungan menit, pilih profil usaha atau pribadi (termasuk tujuan tabungan), lalu mulai dari workspace yang bersih.',
  },
  {
    step: '02',
    title: 'Catat arus kas harian',
    text: 'Masukkan pemasukan, pengeluaran, dan transfer antar rekening. Data langsung masuk dashboard.',
  },
  {
    step: '03',
    title: 'Alokasi, pantau, laporkan',
    text: 'Atur kantong dana dan tabungan, jaga budget, lalu unduh laporan saat dibutuhkan.',
  },
];

const HIGHLIGHTS = [
  {
    icon: LayoutDashboard,
    title: 'Dashboard analitik',
    text: 'Lihat pemasukan, pengeluaran, selisih, dan tren bulanan tanpa buka spreadsheet.',
    color: 'teal',
  },
  {
    icon: PieChart,
    title: 'Alokasi dana cerdas',
    text: 'Persentase kantong otomatis terhitung; over-budget langsung terlihat.',
    color: 'blue',
  },
  {
    icon: Wallet,
    title: 'Multi rekening',
    text: 'Kas, bank, e-wallet — saldonya sinkron dan siap ditransfer.',
    color: 'cyan',
  },
  {
    icon: FileText,
    title: 'Laporan otomatis',
    text: 'Laba rugi & arus kas terbentuk sendiri dari transaksi Anda.',
    color: 'teal',
  },
  {
    icon: Users,
    title: 'Kolaborasi tim',
    text: 'Undang admin atau staff dengan hak akses yang tepat.',
    color: 'blue',
  },
  {
    icon: Download,
    title: 'Export PDF & Excel',
    text: 'Unduh laporan siap cetak untuk perbankan, pajak, atau audit internal.',
    color: 'cyan',
  },
];

const FAQS = [
  {
    q: 'Apakah AturCuan cocok untuk UMKM dan pemula keuangan pribadi?',
    a: 'Ya. Antarmuka dirancang sederhana untuk pemilik usaha maupun siapa saja yang baru mulai mencatat keuangan, tanpa mengorbankan kelengkapan laporan.',
  },
  {
    q: 'Bisa dipakai untuk keuangan pribadi / tabungan?',
    a: 'Bisa. Buat workspace pribadi, catat pemasukan, sisihkan ke kantong tabungan, dan pantau saldo di beberapa rekening dalam satu tempat.',
  },
  {
    q: 'Apakah saya bisa mencoba Pro gratis?',
    a: 'Bisa. Paket Pro menyediakan trial 30 hari agar Anda merasakan fitur export, branding, dan kapasitas lebih besar sebelum berlangganan.',
  },
  {
    q: 'Data keuangan saya aman?',
    a: 'Kami menerapkan autentikasi berlapis, isolasi data per workspace, dan praktik keamanan standar untuk aplikasi keuangan online.',
  },
  {
    q: 'Bisakah dipakai lebih dari satu usaha?',
    a: 'Paket Business mendukung hingga 3 workspace sehingga Anda bisa mengelola beberapa UMKM atau tujuan keuangan dalam satu akun pemilik.',
  },
];

function formatIDR(amount: number) {
  return new Intl.NumberFormat('id-ID').format(amount);
}

export default function LandingPage() {
  return (
    <div className="landing-page lp-root">
      <nav className="landing-nav lp-nav">
        <Link href="/" className="landing-nav-brand" style={{ textDecoration: 'none', color: 'inherit' }}>
          <BrandLogo size={40} />
          <span className="landing-nav-brand-name">
            Atur<span className="landing-nav-brand-accent">Cuan</span>
          </span>
        </Link>
        <div className="lp-nav-center">
          <a href="#fitur">Fitur</a>
          <a href="#cara-kerja">Cara kerja</a>
          <a href="#harga">Harga</a>
          <a href="#faq">FAQ</a>
        </div>
        <div className="landing-nav-links">
          <Link href="/login" className="btn btn-ghost">
            Masuk
          </Link>
          <Link href="/register" className="btn btn-primary lp-btn-brand">
            Daftar Gratis
          </Link>
        </div>
      </nav>

      <LandingThemeFab />

      <section className="lp-hero">
        <div className="lp-hero-atmosphere" aria-hidden />
        <div className="lp-hero-inner">
          <div className="lp-hero-copy">
            <div className="lp-hero-brand">
              <BrandLogo size={72} className="lp-hero-logo" />
              <h1 className="lp-brand-name">
                Atur<span>Cuan</span>
              </h1>
            </div>
            <p className="lp-hero-headline">
              Keuangan usaha dan pribadi, lebih rapi.
            </p>
            <p className="lp-hero-support">
              Catat pemasukan &amp; pengeluaran, sisihkan tabungan lewat kantong dana, pantau saldo rekening —
              cocok untuk UMKM maupun keuangan harian.
            </p>
            <div className="lp-hero-actions">
              <Link href="/register" className="btn btn-primary btn-lg lp-btn-brand">
                Mulai gratis
                <ArrowRight size={18} />
              </Link>
              <a href="#fitur" className="btn btn-secondary btn-lg">
                Lihat fitur
              </a>
            </div>
          </div>

          <div className="lp-hero-visual">
            <div className="lp-window lp-hero-window">
              <div className="lp-window-bar">
                <div className="lp-window-dots" aria-hidden>
                  <span />
                  <span />
                  <span />
                </div>
                <div className="lp-window-brand">
                  <BrandLogo size={20} />
                  <span>Dashboard · AturCuan</span>
                </div>
              </div>
              <div className="lp-window-body">
                <Image
                  src="/images/feature-dashboard.png"
                  alt="Preview dashboard keuangan AturCuan"
                  width={1440}
                  height={900}
                  className="lp-shot"
                  priority
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-section" id="fitur">
        <LandingShowcase />
      </section>

      <section className="lp-section lp-section-tight">
        <div className="lp-section-head">
          <p className="lp-section-eyebrow">Kenapa AturCuan</p>
          <h2>Dirancang untuk pemilik usaha dan siapa saja yang ingin menabung serta mengatur keuangan lebih rapi</h2>
          <p className="lp-section-lead">
            Tanpa jargon akuntansi rumit — fokus pada kejelasan angka dan aksi yang bisa Anda ambil hari ini.
          </p>
        </div>
        <div className="lp-highlight-grid">
          {HIGHLIGHTS.map(({ icon: Icon, title, text, color }) => (
            <article key={title} className={`lp-highlight lp-highlight-${color}`}>
              <div className="lp-highlight-icon">
                <Icon size={22} />
              </div>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section" id="cara-kerja">
        <div className="lp-section-head">
          <p className="lp-section-eyebrow">Cara kerja</p>
          <h2>Tiga langkah menuju keuangan yang teratur</h2>
          <p className="lp-section-lead">Setup singkat, manfaat langsung terasa di minggu pertama.</p>
        </div>
        <ol className="lp-steps">
          {STEPS.map((item) => (
            <li key={item.step} className="lp-step">
              <span className="lp-step-num">{item.step}</span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="lp-section lp-gallery">
        <div className="lp-section-head">
          <p className="lp-section-eyebrow">Inside the product</p>
          <h2>Screenshot fitur yang siap dipakai</h2>
          <p className="lp-section-lead">
            Antarmuka nyata AturCuan — dengan logo brand Anda di setiap layar.
          </p>
        </div>
        <div className="lp-gallery-grid">
          {[
            { src: '/images/feature-transactions.png', label: 'Pencatatan transaksi', alt: 'Screenshot transaksi AturCuan' },
            { src: '/images/feature-budget.png', label: 'Alokasi & tabungan', alt: 'Screenshot alokasi dana AturCuan' },
            { src: '/images/feature-reports.png', label: 'Laporan keuangan', alt: 'Screenshot laporan AturCuan' },
          ].map((shot) => (
            <figure key={shot.src} className="lp-gallery-item">
              <div className="lp-window">
                <div className="lp-window-bar">
                  <div className="lp-window-dots" aria-hidden>
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="lp-window-brand">
                    <BrandLogo size={18} />
                    <span>{shot.label}</span>
                  </div>
                </div>
                <div className="lp-window-body">
                  <Image src={shot.src} alt={shot.alt} width={1200} height={750} className="lp-shot" />
                </div>
              </div>
              <figcaption>{shot.label}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="lp-section" id="harga">
        <div className="lp-section-head">
          <p className="lp-section-eyebrow">Harga transparan</p>
          <h2>Mulai gratis, naik level saat kebutuhan tumbuh</h2>
          <p className="lp-section-lead">
            Satu harga untuk usaha maupun keuangan pribadi &amp; tabungan. Tanpa biaya tersembunyi —
            upgrade kapan saja.
          </p>
        </div>

        <div className="lp-pricing">
          <article className="lp-price-card">
            <h3>Free</h3>
            <p className="lp-price-tagline">Mulai catat belanja &amp; sisihkan tabungan</p>
            <p className="lp-price-amount">
              Rp 0<span>/bulan</span>
            </p>
            <ul>
              <li>
                <Check size={16} /> 100 transaksi/bulan
              </li>
              <li>
                <Check size={16} /> 2 rekening · 1 anggota
              </li>
              <li>
                <Check size={16} /> 4 kategori custom
              </li>
              <li>
                <Check size={16} /> 3 kantong alokasi
              </li>
              <li>
                <Check size={16} /> Transfer antar rekening
              </li>
            </ul>
            <Link href="/register" className="btn btn-secondary" style={{ width: '100%' }}>
              Mulai gratis
            </Link>
          </article>

          <article className="lp-price-card">
            <h3>Basic</h3>
            <p className="lp-price-tagline">Lebih longgar untuk pribadi &amp; usaha kecil</p>
            <p className="lp-price-amount">
              Rp {formatIDR(PLAN_PRICES_IDR.BASIC)}
              <span>/bulan</span>
            </p>
            <ul>
              <li>
                <Check size={16} /> 500 transaksi/bulan
              </li>
              <li>
                <Check size={16} /> 5 rekening · 1 anggota
              </li>
              <li>
                <Check size={16} /> 10 kategori custom
              </li>
              <li>
                <Check size={16} /> 4 kantong alokasi
              </li>
              <li>
                <Check size={16} /> Export laporan
              </li>
              <li>
                <Check size={16} /> Periode dashboard custom
              </li>
            </ul>
            <Link href="/register" className="btn btn-secondary" style={{ width: '100%' }}>
              Pilih Basic
            </Link>
          </article>

          <article className="lp-price-card lp-price-card-featured">
            <p className="lp-price-badge">
              <Sparkles size={14} /> Paling populer
            </p>
            <h3>Pro</h3>
            <p className="lp-price-tagline">Untuk usaha kecil atau pribadi yang lebih aktif</p>
            <p className="lp-price-amount">
              Rp {formatIDR(PLAN_PRICES_IDR.PRO)}
              <span>/bulan</span>
            </p>
            <ul>
              <li>
                <Check size={16} /> Transaksi unlimited
              </li>
              <li>
                <Check size={16} /> 10 rekening · 2 anggota
              </li>
              <li>
                <Check size={16} /> Utang &amp; piutang
              </li>
              <li>
                <Check size={16} /> Gaji karyawan &amp; absensi
              </li>
              <li>
                <Check size={16} /> Export, branding &amp; tipe bisnis
              </li>
              <li>
                <Check size={16} /> Coba gratis 30 hari
              </li>
            </ul>
            <Link href="/register" className="btn btn-primary lp-btn-brand" style={{ width: '100%' }}>
              Coba Pro gratis
            </Link>
          </article>

          <article className="lp-price-card">
            <h3>Business</h3>
            <p className="lp-price-tagline">Multi workspace untuk beberapa usaha</p>
            <p className="lp-price-amount">
              Rp {formatIDR(PLAN_PRICES_IDR.BUSINESS)}
              <span>/bulan</span>
            </p>
            <ul>
              <li>
                <Check size={16} /> Semua fitur Pro
              </li>
              <li>
                <Check size={16} /> Rekening & anggota unlimited
              </li>
              <li>
                <Check size={16} /> Kantong alokasi unlimited
              </li>
              <li>
                <Check size={16} /> Hingga 3 workspace
              </li>
              <li>
                <Check size={16} /> Prioritas support
              </li>
            </ul>
            <Link href="/register" className="btn btn-secondary" style={{ width: '100%' }}>
              Pilih Business
            </Link>
          </article>
        </div>
      </section>

      <section className="lp-section lp-section-tight" id="faq">
        <div className="lp-section-head">
          <p className="lp-section-eyebrow">FAQ</p>
          <h2>Pertanyaan yang sering muncul</h2>
        </div>
        <div className="lp-faq">
          {FAQS.map((item) => (
            <details key={item.q} className="lp-faq-item">
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="lp-final-cta">
        <div className="lp-final-cta-inner">
          <div className="lp-final-cta-brand">
            <BrandLogo size={56} />
            <ShieldCheck size={22} className="lp-final-shield" aria-hidden />
          </div>
          <h2>Siap atur cuan Anda?</h2>
          <p>
            Untuk usaha, keuangan pribadi, dan tabungan — rapi tanpa spreadsheet berantakan.
          </p>
          <div className="lp-hero-actions" style={{ justifyContent: 'center' }}>
            <Link href="/register" className="btn btn-primary btn-lg lp-btn-brand">
              Daftar gratis sekarang
              <ArrowRight size={18} />
            </Link>
            <Link href="/login" className="btn btn-secondary btn-lg">
              Saya sudah punya akun
            </Link>
          </div>
        </div>
      </section>

      <footer className="landing-footer legal-footer lp-footer">
        <div className="lp-footer-brand">
          <BrandLogo size={32} />
          <div>
            <strong>AturCuan</strong>
            <p>Platform keuangan untuk UMKM dan pribadi di Indonesia.</p>
          </div>
        </div>
        <div className="legal-footer-links">
          <Link href="/terms">Syarat & Ketentuan</Link>
          <Link href="/privacy">Kebijakan Privasi</Link>
          <Link href="/refund">Kebijakan Pengembalian</Link>
          <Link href="/contact">Kontak</Link>
        </div>
        <p>
          © {new Date().getFullYear()} {siteConfig.name}. Semua hak dilindungi.
        </p>
      </footer>
    </div>
  );
}
