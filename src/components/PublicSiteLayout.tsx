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
    <div className="landing-page">
      <nav className="landing-nav">
        <Link href="/" className="landing-nav-brand" style={{ textDecoration: 'none', color: 'inherit' }} aria-label="AturCuan beranda">
          <BrandLogo size={32} className="landing-nav-logo" />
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

      <SiteFooter />
    </div>
  );
}
