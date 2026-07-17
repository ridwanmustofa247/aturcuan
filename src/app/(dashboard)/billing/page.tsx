'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  Check,
  Crown,
  Loader2,
  Shield,
  Sparkles,
  Users,
  Wallet,
  Zap,
  Layers,
  Receipt,
  FolderTree,
  X,
  ArrowRight,
} from 'lucide-react';
import { ALL_PLANS, PLAN_LABELS, planAtLeast } from '@/lib/subscription/plans';
import { PAID_PLANS, PLAN_PRICES_IDR, type SubscriptionPlan } from '@/lib/subscription/types';

const RECOMMENDED_PLAN: SubscriptionPlan = 'PRO';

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
  prices: typeof PLAN_PRICES_IDR;
  trialDaysRemaining: number | null;
  canStartTrial: boolean;
  midtransConfigured: boolean;
  role: string;
  overLimit?: {
    accounts: boolean;
    members: boolean;
    customCategories: boolean;
    allocationCategories: boolean;
  };
  hasOverLimit?: boolean;
};

function formatIdr(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function limitLabel(used: number, max: number | null) {
  if (max == null) return `${used} / ∞`;
  return `${used} / ${max}`;
}

const PLAN_FEATURES: Record<SubscriptionPlan, string[]> = {
  FREE: [
    '100 transaksi/bulan',
    '2 rekening · 1 anggota',
    '4 kategori custom',
    '3 kantong alokasi',
    'Transfer antar rekening',
  ],
  BASIC: [
    '500 transaksi/bulan',
    '5 rekening · 1 anggota',
    '10 kategori custom',
    '4 kantong alokasi',
    'Export laporan',
    'Periode dashboard custom',
  ],
  PRO: [
    'Transaksi unlimited',
    '10 rekening · 2 anggota',
    'Utang & piutang',
    'Gaji karyawan & absensi',
    '5 kantong alokasi',
    'Export, branding & tipe bisnis',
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

const COMPARE_ROWS: { label: string; values: Record<SubscriptionPlan, string> }[] = [
  {
    label: 'Transaksi',
    values: { FREE: '100/bln', BASIC: '500/bln', PRO: 'Unlimited', BUSINESS: 'Unlimited' },
  },
  { label: 'Rekening', values: { FREE: '2', BASIC: '5', PRO: '10', BUSINESS: 'Unlimited' } },
  { label: 'Anggota tim', values: { FREE: '1', BASIC: '1', PRO: '2', BUSINESS: 'Unlimited' } },
  { label: 'Kategori custom', values: { FREE: '4', BASIC: '10', PRO: 'Unlimited', BUSINESS: 'Unlimited' } },
  { label: 'Kantong alokasi', values: { FREE: '3', BASIC: '4', PRO: '5', BUSINESS: 'Unlimited' } },
  { label: 'Export laporan', values: { FREE: '—', BASIC: 'Ya', PRO: 'Ya', BUSINESS: 'Ya' } },
  { label: 'Utang & piutang', values: { FREE: '—', BASIC: '—', PRO: 'Ya', BUSINESS: 'Ya' } },
  { label: 'Gaji karyawan', values: { FREE: '—', BASIC: '—', PRO: 'Ya', BUSINESS: 'Ya' } },
  { label: 'Logo / branding', values: { FREE: '—', BASIC: '—', PRO: 'Ya', BUSINESS: 'Ya' } },
  { label: 'Workspace', values: { FREE: '1', BASIC: '1', PRO: '1', BUSINESS: 'Hingga 3' } },
];

export default function BillingPage() {
  const { data: session, update } = useSession();
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [compareOpen, setCompareOpen] = useState(false);

  const isOwner = (session?.user as { role?: string } | undefined)?.role === 'OWNER';
  const companyName =
    (session?.user as { companyName?: string } | undefined)?.companyName || 'workspace';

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

  const handleCheckout = async (plan: (typeof PAID_PLANS)[number]) => {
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
        onSuccess: async (result) => {
          try {
            const orderId =
              result && typeof result === 'object' && 'order_id' in result
                ? String((result as { order_id?: string }).order_id || json.orderId)
                : json.orderId;
            const confirmRes = await fetch('/api/billing/confirm', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId, plan }),
            });
            const confirmJson = await confirmRes.json().catch(() => ({}));
            if (!confirmRes.ok) {
              throw new Error(confirmJson.error || 'Pembayaran berhasil, tapi aktivasi plan gagal');
            }
            setMessage(confirmJson.message || 'Pembayaran berhasil. Plan Anda sudah diperbarui.');
            setCompareOpen(false);
            await update();
            await loadBilling();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Gagal mengaktifkan plan setelah pembayaran');
            await loadBilling();
          }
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
      <div className="billing-page">
        <div className="billing-skeleton">
          <div className="skeleton billing-skeleton-bar" />
          <div className="billing-skeleton-stats">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="skeleton billing-skeleton-stat" />
            ))}
          </div>
          <div className="skeleton billing-skeleton-table" />
        </div>
      </div>
    );
  }

  const canTrial = isOwner && data.canStartTrial;
  const isTrialing = data.subscription.status === 'TRIALING';
  const planAccent =
    data.effectivePlan === 'FREE'
      ? 'free'
      : data.effectivePlan === 'BASIC'
        ? 'basic'
        : data.effectivePlan === 'PRO'
          ? 'pro'
          : 'business';
  const periodEnd = data.subscription.currentPeriodEnd
    ? new Date(data.subscription.currentPeriodEnd).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  const usageTiles = [
    {
      label: 'Transaksi',
      value: limitLabel(data.usage.transactionsThisMonth, data.limits.transactionsPerMonth),
      icon: Receipt,
      max: data.limits.transactionsPerMonth,
      used: data.usage.transactionsThisMonth,
    },
    {
      label: 'Rekening',
      value: limitLabel(data.usage.accounts, data.limits.maxAccounts),
      icon: Wallet,
      max: data.limits.maxAccounts,
      used: data.usage.accounts,
    },
    {
      label: 'Anggota',
      value: limitLabel(data.usage.members, data.limits.maxMembers),
      icon: Users,
      max: data.limits.maxMembers,
      used: data.usage.members,
    },
    {
      label: 'Kategori',
      value: limitLabel(data.usage.customCategories, data.limits.maxCustomCategories),
      icon: FolderTree,
      max: data.limits.maxCustomCategories,
      used: data.usage.customCategories,
    },
    {
      label: 'Alokasi',
      value: limitLabel(data.usage.allocationCategories, data.limits.maxAllocationCategories),
      icon: Layers,
      max: data.limits.maxAllocationCategories,
      used: data.usage.allocationCategories,
    },
  ];

  return (
    <div className="billing-page">
      <div className="page-header billing-header">
        <div>
          <h1 className="page-title">Langganan & Billing</h1>
          <p className="page-subtitle">Kelola plan untuk {companyName}</p>
        </div>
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

      {data.hasOverLimit && (
        <div className="alert alert-warning" style={{ marginBottom: 16 }}>
          <strong>Melebihi limit plan.</strong> Resource tertua tetap aktif; sisanya terkunci
          (read-only). Upgrade plan atau hapus resource agar semua kembali writable.
        </div>
      )}

      <section className={`billing-hero billing-hero--${planAccent}`}>
        <div className="billing-hero-main">
          <span className="billing-hero-eyebrow">Plan aktif</span>
          <div className="billing-hero-title-row">
            <h2 className="billing-hero-plan">{PLAN_LABELS[data.effectivePlan]}</h2>
            {isTrialing && data.trialDaysRemaining != null && (
              <span className="billing-hero-trial">Trial {data.trialDaysRemaining}h</span>
            )}
          </div>
          <p className="billing-hero-desc">
            {data.effectivePlan === 'FREE'
              ? 'Batas transaksi & fitur dasar berlaku. Naik plan untuk kapasitas dan fitur lebih lengkap.'
              : data.effectivePlan === 'BASIC'
                ? 'Kapasitas lebih besar + export laporan. Upgrade ke Pro untuk utang, gaji, dan branding.'
                : isTrialing
                  ? `Trial Pro aktif · sisa ${data.trialDaysRemaining ?? 0} hari. Setelah trial, limit mengikuti plan Free kecuali Anda upgrade.`
                  : data.effectivePlan === 'PRO'
                    ? 'Transaksi unlimited, utang, gaji, dan branding aktif di workspace ini.'
                    : 'Semua fitur Pro plus rekening, anggota, dan hingga 3 workspace.'}
          </p>
          <dl className="billing-hero-meta">
            <div>
              <dt>Workspace</dt>
              <dd>{companyName}</dd>
            </div>
            <div>
              <dt>Periode</dt>
              <dd>{periodEnd ? `s/d ${periodEnd}` : '—'}</dd>
            </div>
            <div>
              <dt>Pembayaran</dt>
              <dd>Midtrans</dd>
            </div>
          </dl>
        </div>

        <div className="billing-hero-actions">
          {!isOwner && <p className="billing-owner-hint">Hanya owner yang dapat mengubah plan.</p>}
          {isOwner && canTrial && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!actionLoading}
              onClick={handleStartTrial}
            >
              {actionLoading === 'trial' ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <Sparkles size={16} />
              )}
              Coba Pro 30 hari
            </button>
          )}
          {isOwner && data.effectivePlan === 'FREE' && !canTrial && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!actionLoading || !data.midtransConfigured}
              onClick={() => setCompareOpen(true)}
            >
              {actionLoading ? <Loader2 size={16} className="spin" /> : <Zap size={16} />}
              Lihat paket & upgrade
            </button>
          )}
          {isOwner && data.effectivePlan === 'BASIC' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!actionLoading || !data.midtransConfigured}
              onClick={() => handleCheckout('PRO')}
            >
              {actionLoading === 'PRO' ? <Loader2 size={16} className="spin" /> : <Zap size={16} />}
              Upgrade ke Pro
            </button>
          )}
          {isOwner && (data.effectivePlan === 'PRO' || isTrialing) && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!actionLoading || !data.midtransConfigured}
              onClick={() => handleCheckout('BUSINESS')}
            >
              {actionLoading === 'BUSINESS' ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <Crown size={16} />
              )}
              Naik ke Business
            </button>
          )}
          {isOwner && data.effectivePlan === 'BUSINESS' && !isTrialing && (
            <span className="billing-active-pill">
              <Check size={14} /> Plan tertinggi
            </span>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setCompareOpen(true)}
          >
            Bandingkan semua paket
            <ArrowRight size={16} />
          </button>
        </div>
      </section>

      <section className="billing-usage-strip">
        <div className="billing-section-row">
          <h2>Penggunaan bulan ini</h2>
          <p>Kuota mengikuti plan {PLAN_LABELS[data.effectivePlan]}</p>
        </div>
        <div className="billing-usage-tiles">
          {usageTiles.map((tile) => {
            const Icon = tile.icon;
            const pct =
              tile.max != null ? Math.min(100, Math.round((tile.used / tile.max) * 100)) : 100;
            const danger = tile.max != null && pct >= 90;
            return (
              <div
                key={tile.label}
                className={`billing-usage-tile ${danger ? 'is-danger' : ''} ${tile.max == null ? 'is-unlimited' : ''}`}
              >
                <div className="billing-usage-tile-head">
                  <Icon size={16} />
                  <span>{tile.label}</span>
                </div>
                <div className="billing-usage-tile-value">{tile.value}</div>
                <div className="billing-usage-tile-track">
                  <div
                    className="billing-usage-tile-fill"
                    style={{ width: tile.max == null ? '100%' : `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {compareOpen && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="billing-compare-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCompareOpen(false);
          }}
        >
          <div className="modal-content billing-compare-modal">
            <div className="modal-header">
              <div>
                <h2 id="billing-compare-title">Bandingkan paket</h2>
                <p className="billing-compare-modal-sub">
                  Pembayaran via Midtrans · GoPay, QRIS, VA, kartu
                </p>
              </div>
              <button
                type="button"
                className="btn-ghost"
                aria-label="Tutup"
                onClick={() => setCompareOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body billing-compare-modal-body">
              <div className="billing-compare-table-wrap">
                <table className="billing-compare-table">
                  <thead>
                    <tr>
                      <th scope="col">Fitur</th>
                      {ALL_PLANS.map((plan) => {
                        const isCurrent = data.effectivePlan === plan;
                        const isRecommended = plan === RECOMMENDED_PLAN;
                        const price = plan === 'FREE' ? 0 : data.prices[plan];
                        return (
                          <th
                            key={plan}
                            scope="col"
                            className={[
                              'billing-compare-plan',
                              `billing-compare-plan--${plan.toLowerCase()}`,
                              isCurrent ? 'is-current' : '',
                              isRecommended ? 'is-recommended' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            <div className="billing-compare-plan-top">
                              {plan === 'PRO' ? (
                                <Zap size={16} />
                              ) : plan === 'BUSINESS' ? (
                                <Crown size={16} />
                              ) : plan === 'BASIC' ? (
                                <Shield size={16} />
                              ) : (
                                <Sparkles size={16} />
                              )}
                              <span>{PLAN_LABELS[plan]}</span>
                              {isCurrent ? (
                                <em className="billing-compare-active">Aktif</em>
                              ) : isRecommended ? (
                                <em className="billing-compare-recommended">Rekomendasi</em>
                              ) : null}
                            </div>
                            <div className="billing-compare-price">
                              {price === 0 ? 'Gratis' : formatIdr(price)}
                              {price > 0 && <small>/bln</small>}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {COMPARE_ROWS.map((row) => (
                      <tr key={row.label}>
                        <th scope="row">{row.label}</th>
                        {ALL_PLANS.map((plan) => (
                          <td
                            key={plan}
                            className={[
                              data.effectivePlan === plan ? 'is-current' : '',
                              plan === RECOMMENDED_PLAN ? 'is-recommended' : '',
                              `billing-col-${plan.toLowerCase()}`,
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            {row.values[plan] === 'Ya' ? (
                              <span className="billing-yes">
                                <Check size={14} /> Ya
                              </span>
                            ) : row.values[plan] === '—' ? (
                              <span className="billing-no">—</span>
                            ) : (
                              row.values[plan]
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr className="billing-compare-features-row">
                      <th scope="row">Ringkasan</th>
                      {ALL_PLANS.map((plan) => (
                        <td
                          key={plan}
                          className={[
                            data.effectivePlan === plan ? 'is-current' : '',
                            plan === RECOMMENDED_PLAN ? 'is-recommended' : '',
                            `billing-col-${plan.toLowerCase()}`,
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          <ul>
                            {PLAN_FEATURES[plan].slice(0, 4).map((f) => (
                              <li key={f}>{f}</li>
                            ))}
                          </ul>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr>
                      <td />
                      {ALL_PLANS.map((plan) => {
                        const isCurrent = data.effectivePlan === plan;
                        const isLower = !isCurrent && planAtLeast(data.effectivePlan, plan);
                        const isHigher = !isCurrent && !planAtLeast(data.effectivePlan, plan);
                        const isRecommended = plan === RECOMMENDED_PLAN;
                        return (
                          <td
                            key={plan}
                            className={[
                              isCurrent ? 'is-current' : '',
                              isRecommended ? 'is-recommended' : '',
                              `billing-col-${plan.toLowerCase()}`,
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            {isCurrent ? (
                              <button type="button" className="btn btn-secondary" disabled>
                                <Check size={16} /> Plan aktif
                              </button>
                            ) : isLower ? (
                              <button type="button" className="btn btn-secondary" disabled>
                                {plan === 'FREE' ? 'Dasar' : 'Sudah termasuk'}
                              </button>
                            ) : isOwner && isHigher && plan !== 'FREE' ? (
                              <button
                                type="button"
                                className={`btn ${isRecommended ? 'btn-primary' : 'btn-secondary'}`}
                                disabled={!!actionLoading || !data.midtransConfigured}
                                onClick={() => handleCheckout(plan)}
                              >
                                {actionLoading === plan ? (
                                  <Loader2 size={16} className="spin" />
                                ) : null}
                                {data.midtransConfigured
                                  ? `Upgrade ${PLAN_LABELS[plan]}`
                                  : 'Belum dikonfigurasi'}
                              </button>
                            ) : (
                              <span className="billing-owner-hint">Owner only</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
