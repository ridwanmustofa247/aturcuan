import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import BrandLogo from '@/components/BrandLogo';
import SiteFooter from '@/components/SiteFooter';

export default function PublicSiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="landing-page public-site-page">
      <nav className="landing-nav public-site-nav">
        <Link
          href="/"
          className="landing-nav-brand public-site-nav-brand"
          style={{ textDecoration: 'none', color: 'inherit' }}
          aria-label="AturCuan beranda"
        >
          <BrandLogo size={40} className="landing-nav-logo" />
        </Link>
        <div className="landing-nav-links public-site-nav-actions">
          <ThemeToggle compact />
          <Link href="/login" className="btn btn-ghost public-site-login">
            Masuk
          </Link>
          <Link href="/register" className="btn btn-primary">
            Daftar Gratis
          </Link>
        </div>
      </nav>

      <main className="legal-page-main">{children}</main>

      <SiteFooter />
    </div>
  );
}
