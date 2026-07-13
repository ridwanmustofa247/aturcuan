import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import BrandLogo from '@/components/BrandLogo';
import { siteConfig } from '@/lib/site-config';

export default function PublicSiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="landing-page">
      <nav className="landing-nav">
        <Link href="/" className="landing-nav-brand" style={{ textDecoration: 'none', color: 'inherit' }}>
          <BrandLogo size={36} />
          <span className="landing-nav-brand-name">
            Atur<span className="landing-nav-brand-accent">Cuan.com</span>
          </span>
        </Link>
        <div className="landing-nav-links">
          <ThemeToggle compact />
          <Link href="/login" className="btn btn-ghost">
            Masuk
          </Link>
          <Link href="/register" className="btn btn-primary">
            Daftar Gratis
          </Link>
        </div>
      </nav>

      <main className="legal-page-main">{children}</main>

      <footer className="landing-footer legal-footer">
        <div className="legal-footer-links">
          <Link href="/terms">Syarat & Ketentuan</Link>
          <Link href="/privacy">Kebijakan Privasi</Link>
          <Link href="/refund">Kebijakan Pengembalian</Link>
          <Link href="/contact">Kontak</Link>
        </div>
        <p style={{ marginTop: 12 }}>
          © {new Date().getFullYear()} {siteConfig.name}. Semua hak dilindungi.
        </p>
      </footer>
    </div>
  );
}
