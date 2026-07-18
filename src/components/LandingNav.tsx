'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Menu, Moon, Sun, X } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import PwaInstallButton from '@/components/PwaInstallButton';
import { useTheme } from '@/components/ThemeProvider';

const NAV_ITEMS = [
  { href: '#fitur', label: 'Fitur' },
  { href: '#cara-kerja', label: 'Cara kerja' },
  { href: '#harga', label: 'Harga' },
  { href: '#faq', label: 'FAQ' },
] as const;

export default function LandingNav() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false
  );

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  const isDark = !mounted || resolvedTheme === 'dark';

  return (
    <>
    <header className="lp-header">
      <nav className="landing-nav lp-nav" aria-label="Navigasi utama">
        <Link href="/" className="landing-nav-brand" aria-label="AturCuan beranda">
          <BrandLogo size={38} />
          <span className="landing-nav-brand-name">
            Atur<span className="landing-nav-brand-accent">Cuan</span>
          </span>
        </Link>

        <div className="lp-nav-center">
          {NAV_ITEMS.map((item) => (
            <a key={item.href} href={item.href}>
              {item.label}
            </a>
          ))}
        </div>

        <div className="landing-nav-links">
          <button
            type="button"
            className="lp-theme-button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
            title={isDark ? 'Tema terang' : 'Tema gelap'}
          >
            {isDark ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <PwaInstallButton className="btn btn-secondary btn-sm pwa-install-button lp-nav-install" />
          <Link href="/login" className="btn btn-ghost lp-nav-login">
            Masuk
          </Link>
          <Link href="/register" className="btn btn-primary lp-btn-brand lp-nav-cta">
            Daftar Gratis
          </Link>
          <button
            type="button"
            className="lp-menu-button"
            aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={menuOpen}
            aria-controls="lp-mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </nav>
    </header>

      {/* Outside the header: backdrop-filter on .lp-header makes it the containing
          block for fixed descendants on iOS Safari, breaking full-screen overlay. */}
      <div id="lp-mobile-menu" className={`lp-mobile-menu${menuOpen ? ' is-open' : ''}`}>
        <div className="lp-mobile-menu-inner">
          <p>Jelajahi AturCuan</p>
          {NAV_ITEMS.map((item, index) => (
            <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>
              <span>0{index + 1}</span>
              {item.label}
            </a>
          ))}
          <div className="lp-mobile-menu-actions">
            <PwaInstallButton
              className="btn btn-secondary pwa-install-button"
              onNavigate={() => setMenuOpen(false)}
            />
            <Link href="/login" className="btn btn-secondary" onClick={() => setMenuOpen(false)}>
              Masuk
            </Link>
            <Link href="/register" className="btn btn-primary lp-btn-brand" onClick={() => setMenuOpen(false)}>
              Daftar Gratis
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
