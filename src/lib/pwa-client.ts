export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

export const PWA_DISMISS_KEY = 'aturcuan-pwa-install-dismissed';
export const PWA_INSTALLED_KEY = 'aturcuan-pwa-installed';
export const PWA_DISMISS_DAYS = 14;

export function isStandaloneDisplay() {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const mediaMinimal = window.matchMedia('(display-mode: minimal-ui)').matches;
  const mediaWindowControls = window.matchMedia('(display-mode: window-controls-overlay)').matches;
  const iosStandalone =
    'standalone' in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return mediaStandalone || mediaMinimal || mediaWindowControls || iosStandalone;
}

export function markPwaInstalled() {
  try {
    localStorage.setItem(PWA_INSTALLED_KEY, '1');
  } catch {
    /* ignore */
  }
}

export function clearPwaInstalledMark() {
  try {
    localStorage.removeItem(PWA_INSTALLED_KEY);
  } catch {
    /* ignore */
  }
}

export function isMarkedPwaInstalled() {
  try {
    return localStorage.getItem(PWA_INSTALLED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Best-effort installed detection for Chrome/Edge (browser tab after install).
 * Does NOT trust localStorage alone — that flag goes stale after uninstall.
 */
export async function detectPwaInstalled(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isStandaloneDisplay()) return true;

  const nav = navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string }>>;
  };
  if (typeof nav.getInstalledRelatedApps !== 'function') return false;

  try {
    const apps = await nav.getInstalledRelatedApps();
    if (!apps?.length) return false;
    const manifestUrl = new URL('/site.webmanifest', window.location.origin).href;
    return apps.some(
      (app) =>
        app.platform === 'webapp' &&
        (!app.url || app.url === manifestUrl || app.url.startsWith(window.location.origin)),
    );
  } catch {
    return false;
  }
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

export function clearPwaPromptDismiss() {
  try {
    localStorage.removeItem(PWA_DISMISS_KEY);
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
