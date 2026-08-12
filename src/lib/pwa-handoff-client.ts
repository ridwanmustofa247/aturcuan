'use client';

export const PWA_HANDOFF_CACHE = 'aturcuan-pwa-handoff-v1';
export const PWA_HANDOFF_KEY = '/__aturcuan_pwa_handoff';

const PWA_LOGOUT_MARKER = 'aturcuan-pwa-handoff-logout-v1';

function canUseCacheStorage() {
  return typeof window !== 'undefined' && 'caches' in window;
}

function getSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export async function writePwaHandoffToken(token: string) {
  if (!canUseCacheStorage()) return;
  const cache = await window.caches.open(PWA_HANDOFF_CACHE);
  await cache.put(
    PWA_HANDOFF_KEY,
    new Response(JSON.stringify({ token, at: Date.now() }), {
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

export async function readPwaHandoffToken(): Promise<string | null> {
  if (!canUseCacheStorage()) return null;
  const cache = await window.caches.open(PWA_HANDOFF_CACHE);
  const response = await cache.match(PWA_HANDOFF_KEY);
  if (!response) return null;
  try {
    const data = (await response.json()) as { token?: string };
    return typeof data.token === 'string' ? data.token : null;
  } catch {
    return null;
  }
}

/** Remove any pending browser-to-PWA login token before ending a session. */
export async function clearPwaHandoffToken() {
  if (!canUseCacheStorage()) return;
  try {
    const cache = await window.caches.open(PWA_HANDOFF_CACHE);
    await cache.delete(PWA_HANDOFF_KEY);
  } catch {
    // Storage can be unavailable in private/restricted browser contexts.
  }
}

/** Prevent the PWA bridge from claiming a token after an explicit logout. */
export function markPwaLogout() {
  getSessionStorage()?.setItem(PWA_LOGOUT_MARKER, '1');
}

export function hasPwaLogoutMarker() {
  return getSessionStorage()?.getItem(PWA_LOGOUT_MARKER) === '1';
}

/** Clear the logout guard after the user starts a new login. */
export function clearPwaLogoutMarker() {
  getSessionStorage()?.removeItem(PWA_LOGOUT_MARKER);
}
