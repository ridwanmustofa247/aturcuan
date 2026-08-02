'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  MARKETING_CONSENT_EVENT,
  readMarketingConsent,
  type MarketingConsent,
} from '@/lib/marketing-consent';
import { isMarketingTrackingPath, META_PIXEL_ID } from '@/lib/marketing-tracking';

type MetaPixelFunction = {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: MetaPixelFunction;
  loaded: boolean;
  version: string;
};

declare global {
  interface Window {
    fbq?: MetaPixelFunction;
    _fbq?: MetaPixelFunction;
    __aturCuanMetaPixelInitialized?: boolean;
  }
}

function expireMetaCookies() {
  for (const name of ['_fbp', '_fbc']) {
    document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
  }
}

function revokeMetaTracking() {
  window.fbq?.('consent', 'revoke');
  expireMetaCookies();
}

function initializeMetaPixel() {
  if (!window.fbq) {
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    } as MetaPixelFunction;

    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    window.fbq = fbq;
    window._fbq = fbq;
  }

  if (!document.getElementById('meta-pixel-script')) {
    const script = document.createElement('script');
    script.id = 'meta-pixel-script';
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
  }

  window.fbq('consent', 'grant');
  if (!window.__aturCuanMetaPixelInitialized) {
    window.fbq('set', 'autoConfig', false, META_PIXEL_ID);
    window.fbq('init', META_PIXEL_ID);
    window.__aturCuanMetaPixelInitialized = true;
  }
  window.fbq('track', 'PageView');
}

export default function MetaPixel() {
  const pathname = usePathname();
  const lastTrackedPath = useRef<string | null>(null);
  const [consent, setConsent] = useState<MarketingConsent | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setConsent(readMarketingConsent()), 0);
    const handleConsent = (event: Event) => {
      setConsent((event as CustomEvent<MarketingConsent>).detail);
    };
    window.addEventListener(MARKETING_CONSENT_EVENT, handleConsent);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(MARKETING_CONSENT_EVENT, handleConsent);
    };
  }, []);

  useEffect(() => {
    if (consent !== 'granted' || !isMarketingTrackingPath(pathname)) {
      revokeMetaTracking();
      lastTrackedPath.current = null;
      return;
    }

    if (lastTrackedPath.current === pathname) return;
    initializeMetaPixel();
    lastTrackedPath.current = pathname;
  }, [consent, pathname]);

  return null;
}
