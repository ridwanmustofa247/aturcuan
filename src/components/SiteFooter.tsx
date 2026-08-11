import Link from 'next/link';
import { Mail, MapPin, Phone } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { SocialBrandIcon } from '@/components/SocialBrandIcons';
import { getConfiguredSocialLinks, siteConfig } from '@/lib/site-config';

function whatsappHref(raw: string) {
  const digits = raw.replace(/\D/g, '');
  return `https://wa.me/${digits}`;
}

export default function SiteFooter({
  showRegisterCta = false,
}: {
  showRegisterCta?: boolean;
}) {
  const social = getConfiguredSocialLinks();
  const year = new Date().getFullYear();

  return (
    <footer className="landing-footer legal-footer site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-grid">
          <div className="site-footer-brand">
            <Link href="/" className="site-footer-brand-mark" aria-label="AturCuan beranda">
              <BrandLogo variant="mark" size={44} className="site-footer-logo-mark" />
              <span className="site-footer-brand-name">AturCuan</span>
            </Link>
            <p className="site-footer-tagline">
              Platform keuangan untuk UMKM dan pribadi di Indonesia.
            </p>
            <p className="site-footer-legal">
              {siteConfig.name} dimiliki dan dioperasikan oleh{' '}
              <Link href="/about">{siteConfig.legalName}</Link>.
            </p>
            {showRegisterCta && (
              <Link href="/register" className="btn btn-primary site-footer-cta">
                Daftar gratis
              </Link>
            )}
          </div>

          <div className="site-footer-col">
            <h3>Tautan</h3>
            <nav className="site-footer-links" aria-label="Tautan footer">
              <Link href="/about">Tentang Kami</Link>
              <Link href="/terms">Syarat &amp; Ketentuan</Link>
              <Link href="/privacy">Kebijakan Privasi</Link>
              <Link href="/refund">Kebijakan Pengembalian</Link>
              <Link href="/contact">Kontak</Link>
            </nav>
          </div>

          <div className="site-footer-col">
            <h3>Kontak</h3>
            <ul className="site-footer-contact">
              <li>
                <Mail size={15} aria-hidden="true" />
                <a href={`mailto:${siteConfig.email}`}>{siteConfig.email}</a>
              </li>
              <li>
                <Phone size={15} aria-hidden="true" />
                <a href={`tel:${siteConfig.phone.replace(/\s+/g, '')}`}>{siteConfig.phone}</a>
              </li>
              <li>
                <Phone size={15} aria-hidden="true" />
                <a href={whatsappHref(siteConfig.whatsapp)} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
              </li>
              <li>
                <MapPin size={15} aria-hidden="true" />
                <span>{siteConfig.address}</span>
              </li>
            </ul>
          </div>

          {social.length > 0 && (
            <div className="site-footer-col">
              <h3>Sosial media</h3>
              <nav className="site-footer-social" aria-label="Sosial media">
                {social.map((item) => (
                  <a
                    key={item.key}
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="site-footer-social-link"
                    aria-label={item.label}
                    title={item.label}
                  >
                    <span className="site-footer-social-icon">
                      <SocialBrandIcon network={item.key} size={18} />
                    </span>
                    <span>{item.label}</span>
                  </a>
                ))}
              </nav>
            </div>
          )}
        </div>

        <p className="site-footer-copy">
          © {year} {siteConfig.name}. Semua hak dilindungi.
          {siteConfig.legalName ? ` ${siteConfig.legalName}.` : ''}
        </p>
      </div>
    </footer>
  );
}
