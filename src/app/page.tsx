import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CheckCircle2,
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
import LandingFeaturePreview from '@/components/LandingFeaturePreview';
import LandingNav from '@/components/LandingNav';
import LandingShowcase from '@/components/LandingShowcase';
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
      <a className="lp-skip-link" href="#konten-utama">
        Lewati ke konten utama
      </a>
      <LandingNav />

      <main id="konten-utama">
        <section className="lp-hero" aria-labelledby="lp-hero-title">
          <div className="lp-hero-atmosphere" aria-hidden />
          <div className="lp-hero-inner">
            <div className="lp-hero-copy">
              <p className="lp-hero-kicker">
                
                Keuangan modern untuk UMKM &amp; pribadi
              </p>
              <h1 id="lp-hero-title">
                Atur Cuan Simple.
                <span> Tanpa Harus Ribet.</span>
              </h1>
              <p className="lp-hero-support">
              Catat setiap transaksi, lalu alokasikan dana untuk kebutuhan usaha, tabungan,
              dan tujuan lainnya secara otomatis—tanpa ribet menghitung manual.
              </p>
              <div className="lp-hero-actions">
                <Link href="/register" className="btn btn-primary btn-lg lp-btn-brand">
                  Mulai gratis
                  <ArrowRight size={18} />
                </Link>
                <a href="#fitur" className="btn btn-secondary btn-lg">
                  Lihat produknya
                </a>
              </div>
              <ul className="lp-hero-assurances" aria-label="Keuntungan memulai">
                <li>
                  <CheckCircle2 size={16} aria-hidden /> Gratis untuk mulai
                </li>
                <li>
                  <CheckCircle2 size={16} aria-hidden /> Tanpa kartu kredit
                </li>
                <li>
                  <CheckCircle2 size={16} aria-hidden /> Setup dalam hitungan menit
                </li>
              </ul>
            </div>

            <div className="lp-hero-visual" aria-label="Preview dashboard AturCuan">
              <div className="lp-hero-glow" aria-hidden />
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
                  <span className="lp-window-status">Tersinkron</span>
                </div>
                <div className="lp-window-body lp-window-body--preview">
                  <LandingFeaturePreview id="dashboard" />
                </div>
              </div>
              <div className="lp-float-card lp-float-card--balance">
                <span>Total saldo</span>
                <strong>Rp 48,7 jt</strong>
                <small>+12,4% bulan ini</small>
              </div>
              <div className="lp-float-card lp-float-card--secure">
                <ShieldCheck size={18} aria-hidden />
                <span>Data aman &amp; terisolasi</span>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-trust-strip" aria-label="Keunggulan AturCuan">
          <div>
            <span>Dipercaya untuk</span>
            <strong>Usaha &amp; pribadi</strong>
          </div>
          <div>
            <span>Mulai dari</span>
            <strong>Rp 0 / bulan</strong>
          </div>
          <div>
            <span>Keamanan</span>
            <strong>Data per workspace</strong>
          </div>
          <div>
            <span>Laporan</span>
            <strong>PDF &amp; Excel</strong>
          </div>
        </section>

        <section className="lp-section lp-section-surface" id="fitur">
          <LandingShowcase />
        </section>

        <section className="lp-section" aria-labelledby="benefit-title">
        <div className="lp-section-head">
          <p className="lp-section-eyebrow">Kenapa AturCuan</p>
          <h2 id="benefit-title">Kontrol penuh tanpa kerumitan aplikasi akuntansi</h2>
          <p className="lp-section-lead">
            Setiap fitur dibuat untuk memberi angka yang jelas dan langkah berikutnya yang mudah dipahami.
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

        <section className="lp-section lp-section-surface" id="cara-kerja">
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
            <Link href="/register" className="btn btn-secondary lp-btn-block">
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
            <Link href="/register" className="btn btn-secondary lp-btn-block">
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
            <Link href="/register" className="btn btn-primary lp-btn-brand lp-btn-block">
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
            <Link href="/register" className="btn btn-secondary lp-btn-block">
              Pilih Business
            </Link>
          </article>
        </div>
      </section>

        <section className="lp-section lp-section-surface" id="faq">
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
          <div className="lp-hero-actions lp-hero-actions--center">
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
      </main>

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
