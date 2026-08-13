'use client';

import { useEffect, useRef } from 'react';
import { signIn } from 'next-auth/react';
import { useResilientSession } from '@/components/ResilientSessionProvider';
import {
  clearPwaHandoffToken,
  clearPwaLogoutMarker,
  hasPwaLogoutMarker,
  readPwaHandoffToken,
  writePwaHandoffToken,
} from '@/lib/pwa-handoff-client';
import { isStandaloneDisplay } from '@/lib/pwa-client';
import { safeInternalRedirectPath } from '@/lib/safe-redirect';

const PUBLISH_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Bridges login from browser → installed PWA.
 * Needed mainly on iOS where standalone PWAs do not share cookies with Safari.
 */
export default function PwaSessionBridge() {
  const { status } = useResilientSession();
  const claimingRef = useRef(false);
  const lastPublishRef = useRef(0);
  const previousStatusRef = useRef<'loading' | 'authenticated' | 'unauthenticated'>('loading');

  // A new manual login may proceed after an earlier explicit logout.
  useEffect(() => {
    if (status === 'authenticated' && previousStatusRef.current === 'unauthenticated') {
      clearPwaLogoutMarker();
    }
    previousStatusRef.current = status;
  }, [status]);

  // While logged in inside the browser, keep a short-lived handoff token available.
  useEffect(() => {
    if (status !== 'authenticated') return;
    if (isStandaloneDisplay()) return;

    let cancelled = false;

    const publish = async () => {
      const now = Date.now();
      if (now - lastPublishRef.current < 30_000) return;
      try {
        const res = await fetch('/api/auth/pwa-handoff', { method: 'POST' });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { token?: string };
        if (!data.token || cancelled) return;
        await writePwaHandoffToken(data.token);
        lastPublishRef.current = Date.now();
      } catch {
        /* ignore */
      }
    };

    void publish();
    const timer = window.setInterval(() => void publish(), PUBLISH_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [status]);

  // When the installed PWA opens without cookies, claim the browser handoff token.
  useEffect(() => {
    if (status !== 'unauthenticated') return;
    if (!isStandaloneDisplay()) return;
    if (hasPwaLogoutMarker()) {
      void clearPwaHandoffToken();
      return;
    }
    if (claimingRef.current) return;

    claimingRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const token = await readPwaHandoffToken();
        if (!token || cancelled || hasPwaLogoutMarker()) return;

        const result = await signIn('pwa-handoff', {
          token,
          redirect: false,
        });

        if (cancelled || hasPwaLogoutMarker()) return;

        if (result?.ok) {
          await clearPwaHandoffToken();
          const next = new URLSearchParams(window.location.search).get('callbackUrl') || '/dashboard';
          window.location.replace(safeInternalRedirectPath(next));
          return;
        }
      } catch {
        /* ignore — user can log in manually */
      } finally {
        claimingRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [status]);

  return null;
}
