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
        aria-label="Open cookie settings"
      >
        Cookie settings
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
          <h2 id="cookie-manage-title">Manage cookies</h2>
          <p>Choose which non-essential cookies you allow on AturCuan&apos;s public pages.</p>
        </div>

        <div className="cookie-preferences">
          <div className="cookie-choice">
            <div>
              <strong>Essential cookies</strong>
              <span>Keep sign-in, session security, and app preferences working.</span>
            </div>
            <span className="cookie-choice-required">Always active</span>
          </div>

          <label className="cookie-choice" htmlFor="marketing-cookie">
            <div>
              <strong>Marketing cookies</strong>
              <span>
                Measure Facebook, Instagram, and TikTok ad performance using Meta Pixel and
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
            Reject non-essential
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => choose(marketingEnabled ? 'granted' : 'denied')}
          >
            Save preferences
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="cookie-consent" role="dialog" aria-modal="false" aria-labelledby="cookie-title">
      <div className="cookie-consent-copy">
        <h2 id="cookie-title">Your privacy choices</h2>
        <p>
          Essential cookies keep sign-in and security working. With your permission, Meta Pixel
          and TikTok Pixel measure ad performance. We do not send financial data or account
          content. <Link href="/privacy">Learn more</Link>.
        </p>
      </div>
      <div className="cookie-consent-actions">
        <button type="button" className="btn btn-secondary" onClick={openSettings}>
          Manage cookies
        </button>
        <button type="button" className="btn btn-primary" onClick={() => choose('granted')}>
          Allow
        </button>
      </div>
    </section>
  );
}
