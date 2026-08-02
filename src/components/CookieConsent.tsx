'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  MARKETING_CONSENT_EVENT,
  readMarketingConsent,
  saveMarketingConsent,
  type MarketingConsent,
} from '@/lib/marketing-consent';
import { isMarketingTrackingPath } from '@/lib/marketing-tracking';

export default function CookieConsent() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<MarketingConsent | null>(null);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [marketingEnabled, setMarketingEnabled] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedConsent = readMarketingConsent();
      setConsent(savedConsent);
      setMarketingEnabled(savedConsent === 'granted');
      setReady(true);
    }, 0);

    const handleConsent = (event: Event) => {
      const value = (event as CustomEvent<MarketingConsent>).detail;
      setConsent(value);
      setMarketingEnabled(value === 'granted');
    };
    window.addEventListener(MARKETING_CONSENT_EVENT, handleConsent);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(MARKETING_CONSENT_EVENT, handleConsent);
    };
  }, []);

  if (!ready || !isMarketingTrackingPath(pathname)) return null;

  const choose = (value: MarketingConsent) => {
    saveMarketingConsent(value);
    setConsent(value);
    setEditing(false);
  };

  const openSettings = () => {
    setMarketingEnabled(consent === 'granted');
    setEditing(true);
  };

  if (consent && !editing) {
    return (
      <button
        type="button"
        className="cookie-settings-trigger"
        onClick={openSettings}
        aria-label="Buka pengaturan cookie"
      >
        Pengaturan cookie
      </button>
    );
  }

  if (editing) {
    return (
      <section
        className="cookie-consent cookie-consent--manage"
        role="dialog"
        aria-modal="false"
        aria-labelledby="cookie-manage-title"
      >
        <div className="cookie-consent-copy">
          <h2 id="cookie-manage-title">Kelola cookie</h2>
          <p>Pilih cookie non-esensial yang Anda izinkan pada halaman publik AturCuan.</p>
        </div>

        <div className="cookie-preferences">
          <div className="cookie-choice">
            <div>
              <strong>Cookie esensial</strong>
              <span>Menjaga login, keamanan sesi, dan preferensi aplikasi.</span>
            </div>
            <span className="cookie-choice-required">Selalu aktif</span>
          </div>

          <label className="cookie-choice" htmlFor="marketing-cookie">
            <div>
              <strong>Cookie pemasaran</strong>
              <span>
                Mengukur hasil iklan Facebook, Instagram, dan TikTok melalui Meta Pixel dan
                TikTok Pixel.
              </span>
            </div>
            <input
              id="marketing-cookie"
              type="checkbox"
              checked={marketingEnabled}
              onChange={(event) => setMarketingEnabled(event.target.checked)}
            />
          </label>
        </div>

        <div className="cookie-consent-actions">
          <button type="button" className="btn btn-secondary" onClick={() => choose('denied')}>
            Tolak non-esensial
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => choose(marketingEnabled ? 'granted' : 'denied')}
          >
            Simpan pilihan
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="cookie-consent" role="dialog" aria-modal="false" aria-labelledby="cookie-title">
      <div className="cookie-consent-copy">
        <h2 id="cookie-title">Pilihan privasi Anda</h2>
        <p>
          Cookie esensial menjaga login dan keamanan. Dengan izin Anda, Meta Pixel dan TikTok
          Pixel digunakan untuk mengukur hasil iklan. Kami tidak mengirimkan data keuangan atau
          isi akun.{' '}
          <Link href="/privacy">Pelajari selengkapnya</Link>.
        </p>
      </div>
      <div className="cookie-consent-actions">
        <button type="button" className="btn btn-secondary" onClick={openSettings}>
          Kelola cookie
        </button>
        <button type="button" className="btn btn-primary" onClick={() => choose('granted')}>
          Izinkan
        </button>
      </div>
    </section>
  );
}
