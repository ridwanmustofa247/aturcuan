'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import {
  PwaInstallContext,
  type PwaInstallContextValue,
} from '@/components/PwaInstallContext';
import PwaInstallPrompt from '@/components/PwaInstallPrompt';
import type { PwaInstallMode } from '@/lib/pwa-install-types';
import {
  clearPwaInstalledMark,
  clearPwaPromptDismiss,
  detectPwaInstalled,
  dismissPwaPrompt,
  getPwaPlatform,
  isDesktopViewport,
  isDismissedRecently,
  isPwaBannerRoute,
  isStandaloneDisplay,
  markPwaInstalled,
  type BeforeInstallPromptEvent,
} from '@/lib/pwa-client';

export type { PwaInstallMode } from '@/lib/pwa-install-types';
export { usePwaInstall, usePwaInstallOptional } from '@/components/PwaInstallContext';

export default function PwaInstallProvider({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const pathname = usePathname();
  const isAuthenticated = status === 'authenticated';
  const onAppRoute = isPwaBannerRoute(pathname);
  const canShowBanner = isAuthenticated && onAppRoute;

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<PwaInstallMode | null>(null);
  const [promptVisible, setPromptVisible] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const canShowBannerRef = useRef(canShowBanner);
  const isInstalledRef = useRef(false);

  useEffect(() => {
    canShowBannerRef.current = canShowBanner;
  }, [canShowBanner]);

  useEffect(() => {
    isInstalledRef.current = isInstalled;
  }, [isInstalled]);

  const setInstalled = useCallback((installed: boolean) => {
    if (installed) {
      markPwaInstalled();
    } else {
      clearPwaInstalledMark();
    }
    isInstalledRef.current = installed;
    setIsInstalled(installed);
    if (installed) {
      setPromptVisible(false);
      setDeferredPrompt(null);
      deferredPromptRef.current = null;
      setMode(null);
    }
  }, []);

  const hidePrompt = useCallback((dismiss = true) => {
    if (dismiss) dismissPwaPrompt();
    setPromptVisible(false);
  }, []);

  const showPrompt = useCallback(() => {
    if (!canShowBannerRef.current || isInstalledRef.current || isStandaloneDisplay()) return;
    if (!deferredPromptRef.current) {
      const platform = getPwaPlatform();
      if (platform === 'ios') setMode('ios');
      else if (platform === 'ios-chrome') setMode('ios-chrome');
      else if (platform === 'macos-safari') setMode('macos-safari');
      else setMode('desktop-guide');
    }
    setPromptVisible(true);
  }, []);

  const maybeShowPrompt = useCallback(() => {
    if (
      !canShowBannerRef.current ||
      isInstalledRef.current ||
      isDismissedRecently() ||
      isStandaloneDisplay()
    ) {
      return;
    }
    setPromptVisible(true);
  }, []);

  const install = useCallback(async () => {
    if (!canShowBannerRef.current || isInstalledRef.current) return;

    if (!deferredPrompt) {
      showPrompt();
      return;
    }

    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      deferredPromptRef.current = null;
      setDeferredPrompt(null);
      setPromptVisible(false);
      if (choice.outcome === 'accepted') {
        setInstalled(true);
      }
    } catch {
      /* user dismissed native prompt */
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt, setInstalled, showPrompt]);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      // Currently running as installed app window.
      if (isStandaloneDisplay()) {
        setInstalled(true);
        return;
      }

      const relatedInstalled = await detectPwaInstalled();
      if (cancelled) return;

      if (relatedInstalled) {
        setInstalled(true);
        return;
      }

      // Browser says app is not installed — clear stale flag from a previous install.
      setInstalled(false);

      const platform = getPwaPlatform();
      setIsDesktop(isDesktopViewport() || platform === 'desktop' || platform === 'macos-safari');

      if (platform === 'ios') {
        setMode('ios');
        return;
      }
      if (platform === 'ios-chrome') {
        setMode('ios-chrome');
        return;
      }
      if (platform === 'macos-safari') {
        setMode('macos-safari');
      }
    };

    void bootstrap();

    const onBeforeInstallPrompt = (event: Event) => {
      // Installable again (e.g. after uninstall) — reset state and show banner.
      event.preventDefault();
      clearPwaInstalledMark();
      clearPwaPromptDismiss();
      isInstalledRef.current = false;
      setIsInstalled(false);

      const promptEvent = event as BeforeInstallPromptEvent;
      deferredPromptRef.current = promptEvent;
      setDeferredPrompt(promptEvent);
      setMode('chromium');
      maybeShowPrompt();
    };

    const onInstalled = () => {
      setInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);

    const onResize = () => {
      const nextPlatform = getPwaPlatform();
      setIsDesktop(
        isDesktopViewport() || nextPlatform === 'desktop' || nextPlatform === 'macos-safari',
      );
    };
    window.addEventListener('resize', onResize);

    // After uninstall, Chrome may fire beforeinstallprompt a bit late.
    // If it arrives, the listener above will show the banner.
    // If user previously dismissed, respect dismiss window.

    return () => {
      cancelled = true;
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('resize', onResize);
    };
  }, [maybeShowPrompt, setInstalled]);

  useEffect(() => {
    if (!canShowBanner || isInstalled) {
      setPromptVisible(false);
      return;
    }

    if (isStandaloneDisplay() || isDismissedRecently() || !mode) return;
    if (mode === 'desktop-guide') return;
    setPromptVisible(true);
  }, [canShowBanner, isInstalled, mode]);

  const value = useMemo<PwaInstallContextValue>(
    () => ({
      canPromptInstall: Boolean(deferredPrompt) && canShowBanner && !isInstalled,
      isDesktop,
      isInstalled,
      mode,
      promptVisible: promptVisible && canShowBanner && !isInstalled,
      installing,
      install,
      showPrompt,
      hidePrompt,
    }),
    [
      canShowBanner,
      deferredPrompt,
      hidePrompt,
      install,
      installing,
      isDesktop,
      isInstalled,
      mode,
      promptVisible,
      showPrompt,
    ],
  );

  return (
    <PwaInstallContext.Provider value={value}>
      {children}
      {canShowBanner && !isInstalled ? <PwaInstallPrompt /> : null}
    </PwaInstallContext.Provider>
  );
}
