'use client';

import { useEffect, useRef } from 'react';
import { signIn, useSession } from 'next-auth/react';
import { isStandaloneDisplay } from '@/lib/pwa-client';
import { safeInternalRedirectPath } from '@/lib/safe-redirect';

const HANDOFF_CACHE = 'aturcuan-pwa-handoff-v1';
const HANDOFF_KEY = '/__aturcuan_pwa_handoff';
const PUBLISH_INTERVAL_MS = 5 * 60 * 1000;

async function writeHandoffToken(token: string) {
  if (!('caches' in window)) return;
  const cache = await caches.open(HANDOFF_CACHE);
  await cache.put(
    HANDOFF_KEY,
    new Response(JSON.stringify({ token, at: Date.now() }), {
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

async function readHandoffToken(): Promise<string | null> {
  if (!('caches' in window)) return null;
  const cache = await caches.open(HANDOFF_CACHE);
  const response = await cache.match(HANDOFF_KEY);
  if (!response) return null;
  try {
    const data = (await response.json()) as { token?: string };
    return typeof data.token === 'string' ? data.token : null;
  } catch {
    return null;
  }
}

async function clearHandoffToken() {
  if (!('caches' in window)) return;
  const cache = await caches.open(HANDOFF_CACHE);
  await cache.delete(HANDOFF_KEY);
}

/**
 * Bridges login from browser → installed PWA.
 * Needed mainly on iOS where standalone PWAs do not share cookies with Safari.
 */
export default function PwaSessionBridge() {
  const { status } = useSession();
  const claimingRef = useRef(false);
  const lastPublishRef = useRef(0);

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
        await writeHandoffToken(data.token);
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
    if (claimingRef.current) return;

    claimingRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const token = await readHandoffToken();
        if (!token || cancelled) return;

        const result = await signIn('pwa-handoff', {
          token,
          redirect: false,
        });

        if (cancelled) return;

        if (result?.ok) {
          await clearHandoffToken();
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
