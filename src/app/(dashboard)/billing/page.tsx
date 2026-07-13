'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Check, Crown, Loader2, Sparkles, Zap } from 'lucide-react';
import { PLAN_LABELS } from '@/lib/subscription/plans';
import type { SubscriptionPlan } from '@/lib/subscription/types';

declare global {
  interface Window {
    snap?: {
      pay: (
        token: string,
        options?: {
          onSuccess?: (result: unknown) => void;
          onPending?: (result: unknown) => void;
          onError?: (result: unknown) => void;
          onClose?: () => void;
        }
      ) => void;
    };
  }
}

type BillingData = {
  effectivePlan: SubscriptionPlan;
  planLabel: string;
  subscription: {
    status: string;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
  };
  usage: {
    transactionsThisMonth: number;
    accounts: number;
    members: number;
    customCategories: number;
    allocationCategories: number;
  };
  limits: {
    transactionsPerMonth: number | null;
    maxAccounts: number | null;
    maxMembers: number | null;
    maxCustomCategories: number | null;
    maxAllocationCategories: number | null;
  };
  prices: { PRO: number; BUSINESS: number };
  trialDaysRemaining: number | null;
  canStartTrial: boolean;
  midtransConfigured: boolean;
  role: string;
};

function formatIdr(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function UsageMeter({
  label,
  used,
  max,
}: {
  label: string;
  used: number;
  max: number | null;
}) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', marginBottom: 4 }}>
        <span>{label}</span>
        <span style={{ color: 'var(--text-secondary)' }}>
          {used}
          {max != null ? ` / ${max}` : ' / unlimited'}
        </span>
      </div>
      {max != null && (
        <div style={{ height: 6, borderRadius: 999, background: 'var(--bg-tertiary)', overflow: 'hidden' }}>
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              background: pct >= 90 ? 'var(--rose)' : 'var(--emerald)',
              transition: 'width 0.2s ease',
            }}
          />
        </div>
      )}
    </div>
  );
}

const PLAN_FEATURES: Record<SubscriptionPlan, string[]> = {
  FREE: [
    '100 transaksi/bulan',
    '2 rekening · 1 anggota',
    '4 kategori custom',
    '3 kantong alokasi',
    'Transfer antar rekening',
  ],
  PRO: [
    'Transaksi unlimited',
    '10 rekening · 2 anggota',
    '5 kantong alokasi',
    'Export laporan & branding',
    'Trial 30 hari tersedia',
  ],
  BUSINESS: [
    'Semua fitur Pro',
    'Rekening & anggota unlimited',
    'Kantong alokasi unlimited',
    'Hingga 3 workspace',
    'Prioritas support',
  ],
};

export default function BillingPage() {
  const { data: session, update } = useSession();
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const isOwner = (session?.user as any)?.role === 'OWNER';

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/billing');
      if (res.ok) setData(await res.json());
    } catch {
      setError('Gagal memuat data billing');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const loadSnapScript = () =>
    new Promise<void>((resolve, reject) => {
      if (window.snap) {
        resolve();
        return;
      }
      const script = document.createElement('script');
      const prod = process.env.NEXT_PUBLIC_MIDTRANS_IS_PRODUCTION === 'true';
      script.src = prod
        ? 'https://app.midtrans.com/snap/snap.js'
        : 'https://app.sandbox.midtrans.com/snap/snap.js';
      script.setAttribute('data-client-key', process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || '');
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Gagal memuat Midtrans Snap'));
      document.body.appendChild(script);
    });

  const handleStartTrial = async () => {
    setActionLoading('trial');
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/billing/trial', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal memulai trial');
      setMessage(json.message || 'Trial berhasil diaktifkan');
      await update();
      await loadBilling();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memulai trial');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCheckout = async (plan: 'PRO' | 'BUSINESS') => {
    setActionLoading(plan);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal membuat checkout');

      await loadSnapScript();
      if (!window.snap) throw new Error('Midtrans Snap tidak tersedia');

      window.snap.pay(json.snapToken, {
        onSuccess: async () => {
          setMessage('Pembayaran berhasil. Plan Anda akan segera diperbarui.');
          await update();
          await loadBilling();
        },
        onPending: () => {
          setMessage('Pembayaran menunggu konfirmasi.');
        },
        onError: () => {
          setError('Pembayaran gagal atau dibatalkan.');
        },
        onClose: () => {
          setActionLoading(null);
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal checkout');
    } finally {
      setActionLoading(null);
    }
  };

  if (loading || !data) {
    return (
      <div className="glass-card-static settings-panel" style={{ textAlign: 'center' }}>
        Memuat billing...
      </div>
    );
  }

  const canTrial = isOwner && data.canStartTrial;

  return (
    <div className="settings-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Langganan & Billing</h1>
          <p className="page-subtitle">
            Kelola plan workspace <strong>{(session?.user as any)?.companyName}</strong>
          </p>
        </div>
        <span
          className={`badge badge-${data.effectivePlan === 'FREE' ? 'amber' : data.effectivePlan === 'PRO' ? 'emerald' : 'purple'}`}
        >
          {data.planLabel}
          {data.subscription.status === 'TRIALING' && data.trialDaysRemaining != null
            ? ` · Trial ${data.trialDaysRemaining}h`
            : ''}
        </span>
      </div>

      {message && (
        <div className="alert alert-success" style={{ marginBottom: 16 }}>
          {message}
        </div>
      )}
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      <div className="two-col-grid" style={{ marginBottom: 20 }}>
        <div className="glass-card-static settings-panel">
          <h2 className="settings-panel-title">Penggunaan bulan ini</h2>
          <UsageMeter
            label="Transaksi"
            used={data.usage.transactionsThisMonth}
            max={data.limits.transactionsPerMonth}
          />
          <UsageMeter label="Rekening" used={data.usage.accounts} max={data.limits.maxAccounts} />
          <UsageMeter label="Anggota tim" used={data.usage.members} max={data.limits.maxMembers} />
          <UsageMeter
            label="Kategori custom"
            used={data.usage.customCategories}
            max={data.limits.maxCustomCategories}
          />
          <UsageMeter
            label="Kantong alokasi"
            used={data.usage.allocationCategories}
            max={data.limits.maxAllocationCategories}
          />
          {data.subscription.currentPeriodEnd && (
            <p style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: 8 }}>
              Periode berbayar berakhir: {new Date(data.subscription.currentPeriodEnd).toLocaleDateString('id-ID')}
            </p>
          )}
        </div>

        <div className="glass-card-static settings-panel">
          <h2 className="settings-panel-title">Plan saat ini</h2>
          <p style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 8 }}>{PLAN_LABELS[data.effectivePlan]}</p>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: 16 }}>
            {data.effectivePlan === 'FREE'
              ? 'Plan gratis dengan batas transaksi, rekening, dan kantong alokasi.'
              : data.subscription.status === 'TRIALING'
                ? 'Trial Pro aktif — nikmati semua fitur Pro selama masa trial.'
                : 'Semua fitur plan ini aktif untuk workspace ini.'}
          </p>

          {!isOwner && (
            <p style={{ fontSize: '0.8125rem', color: 'var(--amber)' }}>
              Hanya owner workspace yang dapat mengubah plan.
            </p>
          )}

          {isOwner && canTrial && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginBottom: 10 }}
              disabled={!!actionLoading}
              onClick={handleStartTrial}
            >
              {actionLoading === 'trial' ? <Loader2 size={16} /> : <Sparkles size={16} />}
              Coba Pro Gratis 30 Hari
            </button>
          )}

          <p style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', margin: 0 }}>
            Pembayaran diproses via Midtrans (GoPay, QRIS, VA, kartu).
          </p>
        </div>
      </div>

      <div
        className="pricing-grid"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}
      >
        {(['FREE', 'PRO', 'BUSINESS'] as SubscriptionPlan[]).map((plan) => {
          const isCurrent = data.effectivePlan === plan;
          const price = plan === 'FREE' ? 0 : data.prices[plan];
          return (
            <div
              key={plan}
              className="glass-card-static settings-panel"
              style={{
                border: isCurrent ? '1px solid var(--emerald)' : '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                {plan === 'PRO' ? (
                  <Zap size={18} color="var(--emerald)" />
                ) : plan === 'BUSINESS' ? (
                  <Crown size={18} color="var(--purple)" />
                ) : null}
                <h3 style={{ margin: 0 }}>{PLAN_LABELS[plan]}</h3>
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: 12 }}>
                {price === 0 ? 'Gratis' : `${formatIdr(price)}/bln`}
              </div>
              <ul
                style={{
                  listStyle: 'none',
                  padding: 0,
                  margin: '0 0 16px',
                  fontSize: '0.8125rem',
                  color: 'var(--text-secondary)',
                }}
              >
                {PLAN_FEATURES[plan].map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {isCurrent ? (
                <button type="button" className="btn btn-secondary" style={{ width: '100%' }} disabled>
                  <Check size={16} /> Plan aktif
                </button>
              ) : plan === 'FREE' ? null : isOwner ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={!!actionLoading || !data.midtransConfigured}
                  onClick={() => handleCheckout(plan)}
                >
                  {actionLoading === plan ? <Loader2 size={16} /> : null}
                  {data.midtransConfigured ? `Upgrade ke ${plan}` : 'Payment belum dikonfigurasi'}
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
