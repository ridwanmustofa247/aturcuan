'use client';

import { createContext, useContext } from 'react';
import type { PwaInstallMode } from '@/lib/pwa-install-types';

export type PwaInstallContextValue = {
  canPromptInstall: boolean;
  isDesktop: boolean;
  isInstalled: boolean;
  mode: PwaInstallMode | null;
  promptVisible: boolean;
  installing: boolean;
  install: () => Promise<void>;
  showPrompt: () => void;
  hidePrompt: (dismiss?: boolean) => void;
};

export const PwaInstallContext = createContext<PwaInstallContextValue | null>(null);

export function usePwaInstall() {
  const ctx = useContext(PwaInstallContext);
  if (!ctx) {
    throw new Error('usePwaInstall must be used within PwaInstallProvider');
  }
  return ctx;
}

export function usePwaInstallOptional() {
  return useContext(PwaInstallContext);
}
