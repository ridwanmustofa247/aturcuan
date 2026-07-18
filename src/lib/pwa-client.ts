export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

export const PWA_DISMISS_KEY = 'aturcuan-pwa-install-dismissed';
export const PWA_DISMISS_DAYS = 14;

export function isStandaloneDisplay() {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    'standalone' in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return mediaStandalone || iosStandalone;
}

export function isDesktopViewport() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(min-width: 900px)').matches;
}

export type PwaPlatform = 'ios' | 'ios-chrome' | 'android' | 'macos-safari' | 'desktop' | 'other';

export function getPwaPlatform(): PwaPlatform {
  if (typeof navigator === 'undefined') return 'other';

  const ua = navigator.userAgent;
  const isIosDevice =
    /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIosAltBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Edg\//.test(ua);
  const isSafari = /Safari/.test(ua) && !isIosAltBrowser && !/Android/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isMac = /Macintosh|Mac OS X/i.test(ua);

  // Chrome/Firefox/Edge on iOS use WebKit and do not support beforeinstallprompt.
  if (isIosDevice && isIosAltBrowser) return 'ios-chrome';
  if (isIosDevice && isSafari) return 'ios';
  if (isAndroid) return 'android';
  if (isMac && isSafari) return 'macos-safari';
  if (isDesktopViewport() || (!isIosDevice && !isAndroid)) return 'desktop';
  return 'other';
}

export function isDismissedRecently() {
  try {
    const raw = localStorage.getItem(PWA_DISMISS_KEY);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt)) return false;
    return Date.now() - dismissedAt < PWA_DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export function dismissPwaPrompt() {
  try {
    localStorage.setItem(PWA_DISMISS_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

/** Public/auth pages where the install banner must never appear. */
const PWA_BANNER_BLOCKED_PREFIXES = [
  '/login',
  '/register',
  '/forgot-password',
  '/verify-email',
  '/verify-2fa',
  '/onboarding',
  '/contact',
] as const;

/**
 * Banner only after the user is inside the app shell.
 * Landing (`/`) and auth pages are excluded even if a session cookie still exists.
 */
export function isPwaBannerRoute(pathname: string | null | undefined) {
  if (!pathname) return false;
  if (pathname === '/') return false;
  return !PWA_BANNER_BLOCKED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}
