'use client';

import Link from 'next/link';
import { Sparkles, X } from 'lucide-react';

export default function UpgradePrompt({
  message,
  upgradePlan = 'PRO',
  onDismiss,
}: {
  message: string;
  upgradePlan?: 'BASIC' | 'PRO' | 'BUSINESS';
  onDismiss?: () => void;
}) {
  const planLabel =
    upgradePlan === 'BASIC' ? 'Starter' : upgradePlan === 'BUSINESS' ? 'Business' : 'Pro';

  return (
    <div
      className="alert"
      style={{
        marginBottom: 16,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        background: 'var(--amber-bg)',
        border: '1px solid color-mix(in srgb, var(--amber) 35%, transparent)',
        color: 'var(--text-primary)',
      }}
    >
      <Sparkles size={18} style={{ color: 'var(--amber)', flexShrink: 0 }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, marginBottom: 2 }}>Upgrade diperlukan</div>
        <div style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>{message}</div>
      </div>
      <Link href="/billing" className="btn btn-primary btn-sm" style={{ whiteSpace: 'nowrap' }}>
        Upgrade {planLabel}
      </Link>
      {onDismiss && (
        <button type="button" className="btn-ghost" onClick={onDismiss} aria-label="Tutup">
          <X size={16} />
        </button>
      )}
    </div>
  );
}
