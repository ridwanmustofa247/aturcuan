'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Clock } from 'lucide-react';

export default function TrialBanner() {
  const { data: session } = useSession();
  const user = session?.user as any;
  const days = user?.trialDaysRemaining;

  if (user?.subscriptionStatus !== 'TRIALING' || days == null) return null;

  return (
    <div
      className="trial-banner"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '10px 16px',
        marginBottom: 16,
        borderRadius: 'var(--radius-sm)',
        background: 'var(--emerald-bg)',
        border: '1px solid color-mix(in srgb, var(--emerald) 30%, transparent)',
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.875rem' }}>
        <Clock size={16} style={{ color: 'var(--emerald)' }} />
        <span>
          Trial Pro berakhir dalam <strong>{days} hari</strong>. Upgrade sekarang agar fitur tetap aktif.
        </span>
      </div>
      <Link href="/billing" className="btn btn-primary btn-sm">
        Upgrade ke Pro
      </Link>
    </div>
  );
}
