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
import {
  ALL_PLANS,
  PLAN_LABELS,
  PLAN_LIMITS,
  planAtLeast,
} from '@/lib/subscription/plans';
import {
  PAID_PLANS,
  PLAN_PRICES_IDR,
  PLAN_PRICES_YEARLY_IDR,
  type BillingInterval,
  type PlanLimits,
  type SubscriptionFeature,
  type SubscriptionPlan,
} from '@/lib/subscription/types';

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
  limits: PlanLimits;
  prices: typeof PLAN_PRICES_IDR;
  pricesYearly?: typeof PLAN_PRICES_YEARLY_IDR;
  planPresentations?: Array<{
    id: string | null;
    plan: SubscriptionPlan;
    displayName: string;
    tagline: string;
    badge: string | null;
    features: string[];
    isVisible: boolean;
    isFeatured: boolean;
    sortOrder: number;
    updatedAt: string | null;
  }>;
  planEntitlements?: Array<{
    id: string | null;
    plan: SubscriptionPlan;
    limits: PlanLimits;
    updatedAt: string | null;
  }>;
  trialDaysRemaining: number | null;
  canStartTrial: boolean;
  xenditConfigured: boolean;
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

export default function BillingPage() {
  const { data: session, update } = useSession();
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [compareOpen, setCompareOpen] = useState(false);
  const [billingInterval, setBillingInterval] = useState<BillingInterval>('monthly');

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
    const timer = window.setTimeout(() => void loadBilling(), 0);
    return () => window.clearTimeout(timer);
  }, [loadBilling]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const canceled = params.get('canceled') === '1';
    const paid = params.get('paid') === '1';
    const orderId = params.get('orderId') || '';
    const plan = params.get('plan') || '';
    const interval = params.get('interval') || '';
    const storageKey = orderId ? `xendit-payment-session:${orderId}` : '';
    let paymentSessionId = '';
    if (storageKey) {
      try {
        const stored = window.sessionStorage.getItem(storageKey);
        if (stored) {
          const parsed = JSON.parse(stored) as { paymentSessionId?: unknown };
          if (typeof parsed.paymentSessionId === 'string') paymentSessionId = parsed.paymentSessionId;
        }
      } catch {
        // The signed webhook remains the fallback if session storage is unavailable.
      }
    }

    if (!canceled && !paid) return;

    const cleanUrl = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('canceled');
      url.searchParams.delete('paid');
      url.searchParams.delete('orderId');
      url.searchParams.delete('plan');
      url.searchParams.delete('interval');
      window.history.replaceState({}, '', `${url.pathname}${url.search}`);
      if (storageKey) window.sessionStorage.removeItem(storageKey);
    };

    if (canceled) {
      const timer = window.setTimeout(() => {
        setError('Pembayaran dibatalkan.');
        cleanUrl();
      }, 0);
      return () => window.clearTimeout(timer);
    }

    if (!orderId || !plan) {
      cleanUrl();
      return;
    }

    let cancelled = false;
    (async () => {
      setActionLoading('confirm');
      setError('');
      setMessage('');
      try {
        const confirmRes = await fetch('/api/billing/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId, plan, interval, paymentSessionId }),
        });
        const confirmJson = await confirmRes.json().catch(() => ({}));
        if (cancelled) return;
        if (!confirmRes.ok) {
          throw new Error(confirmJson.error || 'Pembayaran berhasil, tapi aktivasi plan gagal');
        }
        setMessage(confirmJson.message || 'Pembayaran berhasil. Plan Anda sudah diperbarui.');
        await update();
        await loadBilling();
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Gagal mengaktifkan plan setelah pembayaran');
          await loadBilling();
        }
      } finally {
        if (!cancelled) setActionLoading(null);
        cleanUrl();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadBilling, update]);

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
        body: JSON.stringify({ plan, interval: billingInterval }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Gagal membuat checkout');
      if (!json.paymentUrl || typeof json.paymentUrl !== 'string') {
        throw new Error('URL pembayaran tidak diterima dari server');
      }
      if (!json.paymentSessionId || typeof json.paymentSessionId !== 'string') {
        throw new Error('Sesi pembayaran tidak diterima dari server');
      }

      window.sessionStorage.setItem(
        `xendit-payment-session:${json.orderId}`,
        JSON.stringify({ paymentSessionId: json.paymentSessionId })
      );

      setCompareOpen(false);
      window.location.assign(json.paymentUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal checkout');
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
  const presentationByPlan = new Map(
    (data.planPresentations || []).map((presentation) => [
      presentation.plan,
      presentation,
    ])
  );
  const currentPresentation = presentationByPlan.get(data.effectivePlan);
  const configuredPlans = (data.planPresentations || [])
    .filter((presentation) => presentation.isVisible)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((presentation) => presentation.plan);
  const hasConfiguredPresentations = Boolean(data.planPresentations?.length);
  const displayedPlans: SubscriptionPlan[] = hasConfiguredPresentations
    ? [...configuredPlans]
    : [...ALL_PLANS];
  if (!displayedPlans.includes(data.effectivePlan)) {
    displayedPlans.unshift(data.effectivePlan);
  }
  const visiblePlanSet = new Set(
    hasConfiguredPresentations ? configuredPlans : ALL_PLANS
  );
  const planDisplayName = (plan: SubscriptionPlan) =>
    presentationByPlan.get(plan)?.displayName || PLAN_LABELS[plan];
  const isRecommendedPlan = (plan: SubscriptionPlan) =>
    presentationByPlan.get(plan)?.isFeatured ?? plan === 'PRO';
  const entitlementByPlan = new Map(
    (data.planEntitlements || []).map((entitlement) => [
      entitlement.plan,
      entitlement.limits,
    ])
  );
  const entitlementFor = (plan: SubscriptionPlan) =>
    entitlementByPlan.get(plan) || PLAN_LIMITS[plan];
  const formatConfiguredLimit = (
    value: number | null,
    suffix = ''
  ) => (value === null ? 'Unlimited' : `${value}${suffix}`);
  const featureValue = (
    plan: SubscriptionPlan,
    feature: SubscriptionFeature
  ) => (entitlementFor(plan).features[feature] ? 'Ya' : '—');
  const comparisonRows: Array<{
    label: string;
    value: (plan: SubscriptionPlan) => string;
  }> = [
    {
      label: 'Transaksi',
      value: (plan) =>
        formatConfiguredLimit(entitlementFor(plan).transactionsPerMonth, '/bln'),
    },
    {
      label: 'Rekening',
      value: (plan) => formatConfiguredLimit(entitlementFor(plan).maxAccounts),
    },
    {
      label: 'Anggota tim',
      value: (plan) => formatConfiguredLimit(entitlementFor(plan).maxMembers),
    },
    {
      label: 'Kategori custom',
      value: (plan) =>
        formatConfiguredLimit(entitlementFor(plan).maxCustomCategories),
    },
    {
      label: 'Kantong alokasi',
      value: (plan) =>
        formatConfiguredLimit(entitlementFor(plan).maxAllocationCategories),
    },
    {
      label: 'Periode dashboard custom',
      value: (plan) => featureValue(plan, 'custom_dashboard_period'),
    },
    {
      label: 'Export laporan',
      value: (plan) => featureValue(plan, 'export_reports'),
    },
    {
      label: 'Tipe akun bisnis',
      value: (plan) => featureValue(plan, 'business_account_type'),
    },
    {
      label: 'Logo / branding',
      value: (plan) => featureValue(plan, 'company_branding'),
    },
    {
      label: 'Utang & piutang',
      value: (plan) => featureValue(plan, 'debts'),
    },
    {
      label: 'Invoice',
      value: (plan) => featureValue(plan, 'invoicing'),
    },
    {
      label: 'Gaji karyawan',
      value: (plan) => featureValue(plan, 'payroll'),
    },
    {
      label: 'Chatbot WhatsApp',
      value: (plan) => featureValue(plan, 'whatsapp'),
    },
    {
      label: 'Marketplace',
      value: (plan) =>
        entitlementFor(plan).features.marketplace
          ? formatConfiguredLimit(
              entitlementFor(plan).maxMarketplaceConnections,
              ' toko'
            )
          : '—',
    },
    {
      label: 'Workspace',
      value: (plan) =>
        formatConfiguredLimit(entitlementFor(plan).maxCompaniesOwned),
    },
  ];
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
            <h2 className="billing-hero-plan">
              {planDisplayName(data.effectivePlan)}
            </h2>
            {isTrialing && data.trialDaysRemaining != null && (
              <span className="billing-hero-trial">Trial {data.trialDaysRemaining}h</span>
            )}
          </div>
          <p className="billing-hero-desc">
            {isTrialing
              ? `Trial ${planDisplayName('PRO')} aktif · sisa ${
                  data.trialDaysRemaining ?? 0
                } hari. Setelah trial, limit mengikuti plan Free kecuali Anda upgrade.`
              : currentPresentation?.tagline ||
                'Plan aktif dan siap digunakan di workspace ini.'}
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
              <dd>Xendit</dd>
            </div>
          </dl>
        </div>

        <div className="billing-hero-actions">
          {!isOwner && <p className="billing-owner-hint">Hanya owner yang dapat mengubah plan.</p>}
          {isOwner && canTrial && visiblePlanSet.has('PRO') && (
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
              Coba {planDisplayName('PRO')} 30 hari
            </button>
          )}
          {isOwner && data.effectivePlan === 'FREE' && !canTrial && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!actionLoading || !data.xenditConfigured}
              onClick={() => setCompareOpen(true)}
            >
              {actionLoading ? <Loader2 size={16} className="spin" /> : <Zap size={16} />}
              Lihat paket & upgrade
            </button>
          )}
          {isOwner && data.effectivePlan === 'BASIC' && visiblePlanSet.has('PRO') && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!actionLoading || !data.xenditConfigured}
              onClick={() => handleCheckout('PRO')}
            >
              {actionLoading === 'PRO' ? <Loader2 size={16} className="spin" /> : <Zap size={16} />}
              Upgrade ke {planDisplayName('PRO')}
            </button>
          )}
          {isOwner &&
            (data.effectivePlan === 'PRO' || isTrialing) &&
            visiblePlanSet.has('BUSINESS') && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!!actionLoading || !data.xenditConfigured}
              onClick={() => handleCheckout('BUSINESS')}
            >
              {actionLoading === 'BUSINESS' ? (
                <Loader2 size={16} className="spin" />
              ) : (
                <Crown size={16} />
              )}
              Naik ke {planDisplayName('BUSINESS')}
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
          <p>Kuota mengikuti plan {planDisplayName(data.effectivePlan)}</p>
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
                  Xendit · QRIS, VA, e-wallet, kartu
                  {billingInterval === 'yearly' ? ' · Hemat 2 bulan' : ''}
                </p>
              </div>
              <div className="billing-compare-header-actions">
                <div
                  className="billing-interval-toggle"
                  role="group"
                  aria-label="Periode pembayaran"
                >
                  <button
                    type="button"
                    className={billingInterval === 'monthly' ? 'is-active' : ''}
                    onClick={() => setBillingInterval('monthly')}
                  >
                    Bulanan
                  </button>
                  <button
                    type="button"
                    className={billingInterval === 'yearly' ? 'is-active' : ''}
                    onClick={() => setBillingInterval('yearly')}
                  >
                    Tahunan
                    <span className="billing-interval-save">−2 bln</span>
                  </button>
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
            </div>
            <div className="modal-body billing-compare-modal-body">
              {error && (
                <div className="alert alert-danger" style={{ marginBottom: 12 }}>
                  {error}
                </div>
              )}
              <div className="billing-compare-table-wrap">
                <table className="billing-compare-table billing-compare-table--compact">
                  <thead>
                    <tr>
                      <th scope="col">Fitur</th>
                      {displayedPlans.map((plan) => {
                        const isCurrent = data.effectivePlan === plan;
                        const isRecommended = isRecommendedPlan(plan);
                        const presentation = presentationByPlan.get(plan);
                        const monthly = plan === 'FREE' ? 0 : data.prices[plan];
                        const yearly =
                          plan === 'FREE'
                            ? 0
                            : (data.pricesYearly?.[plan] ?? PLAN_PRICES_YEARLY_IDR[plan]);
                        const price = billingInterval === 'yearly' ? yearly : monthly;
                        const periodSuffix = billingInterval === 'yearly' ? '/thn' : '/bln';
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
                                <Zap size={14} />
                              ) : plan === 'BUSINESS' ? (
                                <Crown size={14} />
                              ) : plan === 'BASIC' ? (
                                <Shield size={14} />
                              ) : (
                                <Sparkles size={14} />
                              )}
                              <span>{planDisplayName(plan)}</span>
                              {isCurrent ? (
                                <em className="billing-compare-active">Aktif</em>
                              ) : isRecommended ? (
                                <em className="billing-compare-recommended">Rekomendasi</em>
                              ) : null}
                            </div>
                            <div className="billing-compare-price">
                              {price === 0 ? 'Gratis' : formatIdr(price)}
                              {price > 0 && <small>{periodSuffix}</small>}
                            </div>
                            {price > 0 && billingInterval === 'yearly' && (
                              <div className="billing-compare-price-hint">
                                ≈ {formatIdr(Math.round(yearly / 12))}
                                /bln
                              </div>
                            )}
                            {presentation?.tagline ? (
                              <p className="billing-compare-tagline">
                                {presentation.tagline}
                              </p>
                            ) : null}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="billing-compare-feature-summary">
                      <th scope="row">Fitur utama</th>
                      {displayedPlans.map((plan) => {
                        const presentation = presentationByPlan.get(plan);
                        return (
                          <td
                            key={plan}
                            className={[
                              data.effectivePlan === plan ? 'is-current' : '',
                              isRecommendedPlan(plan) ? 'is-recommended' : '',
                              `billing-col-${plan.toLowerCase()}`,
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            <ul>
                              {(presentation?.features || []).map((feature) => (
                                <li key={feature}>
                                  <Check size={13} /> {feature}
                                </li>
                              ))}
                            </ul>
                          </td>
                        );
                      })}
                    </tr>
                    {comparisonRows.map((row) => (
                      <tr key={row.label}>
                        <th scope="row">{row.label}</th>
                        {displayedPlans.map((plan) => (
                          <td
                            key={plan}
                            className={[
                              data.effectivePlan === plan ? 'is-current' : '',
                              isRecommendedPlan(plan) ? 'is-recommended' : '',
                              `billing-col-${plan.toLowerCase()}`,
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            {row.value(plan) === 'Ya' ? (
                              <span className="billing-yes" aria-label="Ya">
                                <Check size={14} />
                              </span>
                            ) : row.value(plan) === '—' ? (
                              <span className="billing-no">—</span>
                            ) : (
                              row.value(plan)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td />
                      {displayedPlans.map((plan) => {
                        const isCurrent = data.effectivePlan === plan;
                        const isLower = !isCurrent && planAtLeast(data.effectivePlan, plan);
                        const isHigher = !isCurrent && !planAtLeast(data.effectivePlan, plan);
                        const isRecommended = isRecommendedPlan(plan);
                        const ctaLabel =
                          billingInterval === 'yearly'
                            ? `Bayar ${planDisplayName(plan)}/thn`
                            : `Upgrade ${planDisplayName(plan)}`;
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
                              <button type="button" className="btn btn-secondary btn-sm" disabled>
                                <Check size={14} /> Aktif
                              </button>
                            ) : isLower ? (
                              <button type="button" className="btn btn-secondary btn-sm" disabled>
                                {plan === 'FREE' ? 'Dasar' : 'Termasuk'}
                              </button>
                            ) : isOwner && isHigher && plan !== 'FREE' ? (
                              <button
                                type="button"
                                className={`btn btn-sm ${isRecommended ? 'btn-primary' : 'btn-secondary'}`}
                                disabled={!!actionLoading || !data.xenditConfigured}
                                onClick={() => handleCheckout(plan)}
                              >
                                {actionLoading === plan ? (
                                  <Loader2 size={14} className="spin" />
                                ) : null}
                                {data.xenditConfigured ? ctaLabel : 'Belum siap'}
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
