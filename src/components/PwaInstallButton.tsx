'use client';

import { Download, Monitor } from 'lucide-react';
import { usePwaInstallOptional } from '@/components/PwaInstallContext';

type PwaInstallButtonProps = {
  className?: string;
  compact?: boolean;
  onNavigate?: () => void;
};

export default function PwaInstallButton({
  className = '',
  compact = false,
  onNavigate,
}: PwaInstallButtonProps) {
  const pwa = usePwaInstallOptional();
  // Banner/button only for logged-in users (provider gates canPromptInstall + promptVisible).
  if (!pwa || pwa.isInstalled || !pwa.mode) return null;

  const { canPromptInstall, isDesktop, installing, install, showPrompt, mode } = pwa;
  const useful =
    canPromptInstall ||
    mode === 'macos-safari' ||
    mode === 'desktop-guide' ||
    mode === 'ios' ||
    mode === 'ios-chrome' ||
    isDesktop;
  if (!useful) return null;

  const label = compact ? 'Install' : isDesktop ? 'Install App' : 'Install App';

  return (
    <button
      type="button"
      className={className || 'btn btn-secondary btn-sm pwa-install-button'}
      onClick={() => {
        onNavigate?.();
        if (canPromptInstall) {
          void install();
          return;
        }
        showPrompt();
      }}
      disabled={installing}
      title="Install AturCuan sebagai aplikasi"
    >
      {isDesktop ? <Monitor size={16} /> : <Download size={16} />}
      <span>{installing ? 'Memasang…' : label}</span>
    </button>
  );
}
