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
  dismissPwaPrompt,
  getPwaPlatform,
  isDesktopViewport,
  isDismissedRecently,
  isPwaBannerRoute,
  isStandaloneDisplay,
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

  useEffect(() => {
    canShowBannerRef.current = canShowBanner;
  }, [canShowBanner]);

  const hidePrompt = useCallback((dismiss = true) => {
    if (dismiss) dismissPwaPrompt();
    setPromptVisible(false);
  }, []);

  const showPrompt = useCallback(() => {
    if (!canShowBannerRef.current || isStandaloneDisplay()) return;
    setPromptVisible(true);
  }, []);

  const maybeShowPrompt = useCallback(() => {
    if (!canShowBannerRef.current || isDismissedRecently() || isStandaloneDisplay()) return;
    setPromptVisible(true);
  }, []);

  const install = useCallback(async () => {
    if (!canShowBannerRef.current) return;

    if (!deferredPrompt) {
      showPrompt();
      return;
    }

    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPromptRef.current = null;
      setDeferredPrompt(null);
      setPromptVisible(false);
      setIsInstalled(true);
    } catch {
      /* user dismissed native prompt */
    } finally {
      setInstalling(false);
    }
  }, [deferredPrompt, showPrompt]);

  // Capture install capability on all pages; only show banner inside the app after login.
  useEffect(() => {
    if (isStandaloneDisplay()) {
      setIsInstalled(true);
      return;
    }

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
      return;
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      deferredPromptRef.current = promptEvent;
      setDeferredPrompt(promptEvent);
      setMode('chromium');
      maybeShowPrompt();
    };

    const onInstalled = () => {
      setIsInstalled(true);
      deferredPromptRef.current = null;
      setDeferredPrompt(null);
      setPromptVisible(false);
      setMode(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);

    const desktopFallback = window.setTimeout(() => {
      if (deferredPromptRef.current || isDismissedRecently() || isStandaloneDisplay()) return;
      if (isDesktopViewport() || platform === 'desktop') {
        setMode((current) => current ?? 'desktop-guide');
        maybeShowPrompt();
      }
    }, 3500);

    const onResize = () => {
      const nextPlatform = getPwaPlatform();
      setIsDesktop(
        isDesktopViewport() || nextPlatform === 'desktop' || nextPlatform === 'macos-safari',
      );
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.clearTimeout(desktopFallback);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('resize', onResize);
    };
  }, [maybeShowPrompt]);

  // Show/hide banner when auth or route changes.
  useEffect(() => {
    if (!canShowBanner) {
      setPromptVisible(false);
      return;
    }

    if (isInstalled || isStandaloneDisplay() || isDismissedRecently() || !mode) return;
    setPromptVisible(true);
  }, [canShowBanner, isInstalled, mode]);

  const value = useMemo<PwaInstallContextValue>(
    () => ({
      canPromptInstall: Boolean(deferredPrompt) && canShowBanner,
      isDesktop,
      isInstalled,
      mode,
      promptVisible: promptVisible && canShowBanner,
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
      {canShowBanner ? <PwaInstallPrompt /> : null}
    </PwaInstallContext.Provider>
  );
}
