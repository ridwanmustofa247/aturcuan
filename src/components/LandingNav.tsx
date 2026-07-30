'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Menu, Moon, Sun, X } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { useTheme } from '@/components/ThemeProvider';

const NAV_ITEMS = [
  { href: '#fitur', label: 'Fitur' },
  { href: '#cara-kerja', label: 'Cara kerja' },
  { href: '#harga', label: 'Harga' },
  { href: '#faq', label: 'FAQ' },
] as const;

function scrollToSection(hash: string) {
  const id = hash.replace(/^#/, '');
  const el = document.getElementById(id);
  if (!el) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({
    behavior: reduceMotion ? 'auto' : 'smooth',
    block: 'start',
  });

  if (window.history.replaceState) {
    window.history.replaceState(null, '', `#${id}`);
  }
}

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

  const handleSectionClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    if (!href.startsWith('#')) return;
    event.preventDefault();
    setMenuOpen(false);
    // Close mobile overlay first so scroll height is correct
    window.requestAnimationFrame(() => scrollToSection(href));
  };

  return (
    <>
    <header className="lp-header">
      <nav className="landing-nav lp-nav" aria-label="Navigasi utama">
        <Link href="/" className="landing-nav-brand" aria-label="AturCuan beranda">
          <BrandLogo variant="mark" size={40} className="landing-nav-logo" />
          <span className="landing-nav-brand-name">AturCuan</span>
        </Link>

        <div className="lp-nav-center">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(event) => handleSectionClick(event, item.href)}
            >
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
            <a
              key={item.href}
              href={item.href}
              onClick={(event) => handleSectionClick(event, item.href)}
            >
              <span>0{index + 1}</span>
              {item.label}
            </a>
          ))}
          <div className="lp-mobile-menu-actions">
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
