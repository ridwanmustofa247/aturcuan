'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
  isStandaloneDisplay,
  type BeforeInstallPromptEvent,
} from '@/lib/pwa-client';

export type { PwaInstallMode } from '@/lib/pwa-install-types';
export { usePwaInstall, usePwaInstallOptional } from '@/components/PwaInstallContext';

export default function PwaInstallProvider({ children }: { children: ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<PwaInstallMode | null>(null);
  const [promptVisible, setPromptVisible] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);

  const hidePrompt = useCallback((dismiss = true) => {
    if (dismiss) dismissPwaPrompt();
    setPromptVisible(false);
  }, []);

  const showPrompt = useCallback(() => {
    if (isStandaloneDisplay()) return;
    setPromptVisible(true);
  }, []);

  const install = useCallback(async () => {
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

  useEffect(() => {
    if (isStandaloneDisplay()) {
      setIsInstalled(true);
      return;
    }

    const platform = getPwaPlatform();
    setIsDesktop(isDesktopViewport() || platform === 'desktop' || platform === 'macos-safari');

    if (platform === 'ios') {
      setMode('ios');
      if (!isDismissedRecently()) setPromptVisible(true);
      return;
    }

    if (platform === 'ios-chrome') {
      setMode('ios-chrome');
      if (!isDismissedRecently()) setPromptVisible(true);
      return;
    }

    if (platform === 'macos-safari') {
      setMode('macos-safari');
      if (!isDismissedRecently()) setPromptVisible(true);
      return;
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      deferredPromptRef.current = promptEvent;
      setDeferredPrompt(promptEvent);
      setMode('chromium');
      if (!isDismissedRecently()) setPromptVisible(true);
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
        setPromptVisible(true);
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
  }, []);

  const value = useMemo<PwaInstallContextValue>(
    () => ({
      canPromptInstall: Boolean(deferredPrompt),
      isDesktop,
      isInstalled,
      mode,
      promptVisible,
      installing,
      install,
      showPrompt,
      hidePrompt,
    }),
    [deferredPrompt, hidePrompt, install, installing, isDesktop, isInstalled, mode, promptVisible, showPrompt],
  );

  return (
    <PwaInstallContext.Provider value={value}>
      {children}
      <PwaInstallPrompt />
    </PwaInstallContext.Provider>
  );
}
