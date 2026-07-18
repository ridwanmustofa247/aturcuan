'use client';

import type { ReactNode } from 'react';
import { Download, Monitor, Share, X } from 'lucide-react';
import { usePwaInstallOptional } from '@/components/PwaInstallContext';

export default function PwaInstallPrompt() {
  const pwa = usePwaInstallOptional();
  if (!pwa || !pwa.promptVisible || !pwa.mode || pwa.isInstalled) return null;

  const { mode, isDesktop, installing, install, hidePrompt } = pwa;
  const canInstall = mode === 'chromium';
  const desktopCopy = mode === 'macos-safari' || mode === 'desktop-guide' || (canInstall && isDesktop);

  const title = desktopCopy ? 'Install aplikasi desktop' : 'Install AturCuan';

  let description: ReactNode;
  if (mode === 'chromium' && isDesktop) {
    description = (
      <p>Pasang AturCuan di komputer agar terbuka di jendela sendiri, lebih cepat, dan mudah diakses dari taskbar/dock.</p>
    );
  } else if (mode === 'chromium') {
    description = <p>Pasang AturCuan sebagai aplikasi agar lebih cepat dibuka dari layar utama.</p>;
  } else if (mode === 'ios') {
    description = (
      <p>
        Di iPhone: ketuk <Share size={14} className="pwa-install-inline-icon" aria-hidden /> Share, lalu pilih{' '}
        <strong>Add to Home Screen</strong>.
      </p>
    );
  } else if (mode === 'ios-chrome') {
    description = (
      <p>
        Chrome di iPhone tidak mendukung tombol install otomatis. Buka situs ini di <strong>Safari</strong>, lalu ketuk{' '}
        <Share size={14} className="pwa-install-inline-icon" aria-hidden /> Share → <strong>Add to Home Screen</strong>.
      </p>
    );
  } else if (mode === 'macos-safari') {
    description = (
      <p>
        Di Safari Mac: buka menu <strong>File</strong>, lalu pilih <strong>Add to Dock</strong> (atau Share → Add to
        Dock).
      </p>
    );
  } else {
    description = (
      <p>
        Di Chrome/Edge: klik ikon <strong>Install</strong> di bilah alamat, atau buka menu <strong>⋮</strong> →{' '}
        <strong>Install AturCuan</strong>.
      </p>
    );
  }

  return (
    <div
      className={`pwa-install-prompt${isDesktop ? ' pwa-install-prompt--desktop' : ''}`}
      role="dialog"
      aria-label={title}
    >
      <div className="pwa-install-prompt-icon" aria-hidden>
        {isDesktop ? <Monitor size={18} /> : <Download size={18} />}
      </div>
      <div className="pwa-install-prompt-body">
        <strong>{title}</strong>
        {description}
        <div className="pwa-install-prompt-actions">
          {canInstall ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void install()} disabled={installing}>
              {installing ? 'Memasang…' : isDesktop ? 'Install di desktop' : 'Install'}
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => hidePrompt(true)}>
            Nanti
          </button>
        </div>
      </div>
      <button type="button" className="pwa-install-prompt-close" onClick={() => hidePrompt(true)} aria-label="Tutup">
        <X size={16} />
      </button>
    </div>
  );
}
