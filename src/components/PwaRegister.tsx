'use client';

import { useEffect } from 'react';

function shouldRegisterServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return false;
  // Avoid breaking Next.js HMR in development.
  return process.env.NODE_ENV === 'production';
}

export default function PwaRegister() {
  useEffect(() => {
    if (!shouldRegisterServiceWorker()) return;

    let cancelled = false;

    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        });

        if (cancelled) return;

        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              // New content available; activate on next visit via skipWaiting + clients.claim.
            }
          });
        });
      } catch {
        // Ignore registration failures (unsupported browser, private mode, etc.)
      }
    };

    void register();

    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
