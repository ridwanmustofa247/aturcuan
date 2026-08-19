'use client';

import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import { PLAN_LABELS, normalizePlan } from '@/lib/subscription/plans';
import { getSubscriptionExpiryWarningDays } from '@/lib/subscription/expiry-warning';
import { useSubscriptionCapabilities } from '@/components/SubscriptionCapabilitiesProvider';

export default function SubscriptionExpiryBanner() {
  const {
    loading,
    effectivePlan,
    subscriptionStatus,
    currentPeriodEnd,
  } = useSubscriptionCapabilities();

  if (loading) return null;

  const plan = normalizePlan(effectivePlan);
  const daysRemaining = getSubscriptionExpiryWarningDays({
    plan,
    status: subscriptionStatus,
    currentPeriodEnd,
  });

  if (daysRemaining === null) return null;

  const planLabel = PLAN_LABELS[plan];
  const expiryText =
    daysRemaining === 0
      ? 'hari ini'
      : 'dalam ' + daysRemaining + ' hari';

  return (
    <div
      className="alert alert-warning subscription-expiry-banner"
      role="status"
      aria-live="polite"
      style={{
        marginBottom: 16,
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 8,
          minWidth: 0,
          flex: '1 1 280px',
        }}
      >
        <CalendarClock
          size={17}
          aria-hidden="true"
          style={{ color: 'var(--amber)', flexShrink: 0, marginTop: 2 }}
        />
        <span>
          Langganan <strong>{planLabel}</strong> berakhir <strong>{expiryText}</strong>.
          Perpanjang sekarang agar fitur tetap aktif.
        </span>
      </div>
      <Link href="/billing" className="btn btn-primary btn-sm">
        Perpanjang langganan
      </Link>
    </div>
  );
}
