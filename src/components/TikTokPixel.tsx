'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  MARKETING_CONSENT_EVENT,
  readMarketingConsent,
  type MarketingConsent,
} from '@/lib/marketing-consent';
import { isMarketingTrackingPath, TIKTOK_PIXEL_ID } from '@/lib/marketing-tracking';

type TikTokMethod = (...args: unknown[]) => void;

interface TikTokQueue extends Array<unknown> {
  methods?: string[];
  setAndDefer?: (target: TikTokQueue, method: string) => void;
  instance?: (pixelId: string) => TikTokQueue;
  load?: (pixelId: string, options?: Record<string, unknown>) => void;
  page?: TikTokMethod;
  track?: TikTokMethod;
  grantConsent?: TikTokMethod;
  revokeConsent?: TikTokMethod;
  enableCookie?: TikTokMethod;
  disableCookie?: TikTokMethod;
  _i?: Record<string, TikTokQueue>;
  _t?: Record<string, number>;
  _o?: Record<string, Record<string, unknown>>;
  _u?: string;
}

declare global {
  interface Window {
    ttq?: TikTokQueue;
    TiktokAnalyticsObject?: string;
    __aturCuanTikTokPixelInitialized?: boolean;
  }
}

const TIKTOK_METHODS = [
  'page',
  'track',
  'identify',
  'instances',
  'debug',
  'on',
  'off',
  'once',
  'ready',
  'alias',
  'group',
  'enableCookie',
  'disableCookie',
  'holdConsent',
  'revokeConsent',
  'grantConsent',
];

function setDeferredMethod(target: TikTokQueue, method: string) {
  (target as unknown as Record<string, unknown>)[method] = (...args: unknown[]) => {
    target.push([method, ...args]);
  };
}

function ensureTikTokQueue() {
  window.TiktokAnalyticsObject = 'ttq';
  const ttq = window.ttq ?? ([] as unknown as TikTokQueue);
  window.ttq = ttq;
  ttq.methods = TIKTOK_METHODS;
  ttq.setAndDefer = setDeferredMethod;

  for (const method of TIKTOK_METHODS) {
    if (typeof (ttq as unknown as Record<string, unknown>)[method] !== 'function') {
      setDeferredMethod(ttq, method);
    }
  }

  ttq.instance = (pixelId: string) => {
    ttq._i ??= {};
    const instance = ttq._i[pixelId] ?? ([] as unknown as TikTokQueue);
    ttq._i[pixelId] = instance;
    for (const method of TIKTOK_METHODS) setDeferredMethod(instance, method);
    return instance;
  };

  ttq.load = (pixelId: string, options: Record<string, unknown> = {}) => {
    const source = 'https://analytics.tiktok.com/i18n/pixel/events.js';
    ttq._i ??= {};
    ttq._t ??= {};
    ttq._o ??= {};
    ttq._i[pixelId] = ttq._i[pixelId] ?? ([] as unknown as TikTokQueue);
    ttq._i[pixelId]._u = source;
    ttq._t[pixelId] = Date.now();
    ttq._o[pixelId] = options;

    if (document.getElementById('tiktok-pixel-script')) return;
    const script = document.createElement('script');
    script.id = 'tiktok-pixel-script';
    script.async = true;
    script.src = `${source}?sdkid=${encodeURIComponent(pixelId)}&lib=ttq`;
    document.head.appendChild(script);
  };

  return ttq;
}

function expireTikTokCookies() {
  const names = ['_ttp', '_tt_enable_cookie', 'ttcsid', `ttcsid_${TIKTOK_PIXEL_ID}`];
  for (const name of names) {
    document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
    document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${location.hostname}; SameSite=Lax`;
    document.cookie = `${name}=; Max-Age=0; Path=/; Domain=.${location.hostname}; SameSite=Lax`;
  }
}

function revokeTikTokTracking() {
  window.ttq?.revokeConsent?.();
  window.ttq?.disableCookie?.();
  expireTikTokCookies();
}

function initializeTikTokPixel() {
  const ttq = ensureTikTokQueue();
  ttq.grantConsent?.();
  ttq.enableCookie?.();

  if (!window.__aturCuanTikTokPixelInitialized) {
    ttq.load?.(TIKTOK_PIXEL_ID);
    window.__aturCuanTikTokPixelInitialized = true;
  }

  ttq.page?.();
}

export default function TikTokPixel() {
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
      revokeTikTokTracking();
      lastTrackedPath.current = null;
      return;
    }

    if (lastTrackedPath.current === pathname) return;
    initializeTikTokPixel();
    lastTrackedPath.current = pathname;
  }, [consent, pathname]);

  return null;
}
