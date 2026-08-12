'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  CreditCard,
  Eye,
  EyeOff,
  History,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { useAdminAccess } from '@/components/AdminAccessProvider';
import ModalErrorAlert from '@/components/ModalErrorAlert';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';

type PriceVersion = {
  id: string;
  plan: string;
  monthlyAmount: number;
  yearlyAmount: number;
  effectiveFrom: string;
  createdAt: string;
  canceledAt: string | null;
  createdBy: { name: string; email: string } | null;
};

type PlanCode = 'FREE' | 'BASIC' | 'PRO' | 'BUSINESS';

type PlanPrice = {
  plan: Exclude<PlanCode, 'FREE'>;
  label: string;
  active: PriceVersion | null;
  scheduled: PriceVersion[];
  history: PriceVersion[];
};

type PlanPresentation = {
  id: string | null;
  plan: PlanCode;
  displayName: string;
  tagline: string;
  badge: string | null;
  isVisible: boolean;
  isFeatured: boolean;
  sortOrder: number;
  updatedAt: string | null;
};

type LimitKey =
  | 'transactionsPerMonth'
  | 'maxAccounts'
  | 'maxMembers'
  | 'maxCustomCategories'
  | 'maxAllocationCategories'
  | 'maxMarketplaceConnections'
  | 'maxCompaniesOwned';

type FeatureKey =
  | 'custom_dashboard_period'
  | 'export_reports'
  | 'business_account_type'
  | 'company_branding'
  | 'debts'
  | 'invoicing'
  | 'payroll'
  | 'whatsapp'
  | 'marketplace';

type PlanSystemLimits = Record<LimitKey, number | null> & {
  features: Record<FeatureKey, boolean>;
};

type PlanEntitlement = {
  id: string | null;
  plan: PlanCode;
  limits: PlanSystemLimits;
  updatedAt: string | null;
};

type PlanResponse = {
  currency: string;
  plans: PlanPrice[];
  presentations: PlanPresentation[];
  entitlements: PlanEntitlement[];
  storeNotice: string;
};

const LIMIT_FIELDS: Array<{ key: LimitKey; label: string; help: string }> = [
  {
    key: 'transactionsPerMonth',
    label: 'Transaksi per bulan',
    help: 'Jumlah transaksi baru yang dapat dibuat setiap bulan.',
  },
  {
    key: 'maxAccounts',
    label: 'Rekening',
    help: 'Rekening di luar batas akan menjadi terkunci.',
  },
  {
    key: 'maxMembers',
    label: 'Anggota workspace',
    help: 'Minimal 1 untuk mempertahankan owner workspace.',
  },
  {
    key: 'maxCustomCategories',
    label: 'Kategori custom',
    help: 'Kategori bawaan tidak ikut dihitung.',
  },
  {
    key: 'maxAllocationCategories',
    label: 'Kantong alokasi',
    help: 'Kantong di luar batas akan menjadi terkunci.',
  },
  {
    key: 'maxMarketplaceConnections',
    label: 'Toko marketplace',
    help: 'Isi 0 untuk menolak koneksi toko baru.',
  },
  {
    key: 'maxCompaniesOwned',
    label: 'Workspace yang dimiliki',
    help: 'Jumlah workspace yang dapat dibuat sebagai owner.',
  },
];

const FEATURE_FIELDS: Array<{ key: FeatureKey; label: string; help: string }> = [
  {
    key: 'custom_dashboard_period',
    label: 'Periode dashboard custom',
    help: 'Memilih rentang laporan dashboard sendiri.',
  },
  {
    key: 'export_reports',
    label: 'Export laporan',
    help: 'Mengunduh laporan PDF dan Excel.',
  },
  {
    key: 'business_account_type',
    label: 'Tipe akun bisnis',
    help: 'Membuat workspace dengan tipe bisnis.',
  },
  {
    key: 'company_branding',
    label: 'Logo & branding',
    help: 'Logo perusahaan dan branding dokumen.',
  },
  { key: 'debts', label: 'Utang & piutang', help: 'Modul utang dan piutang.' },
  { key: 'invoicing', label: 'Invoice', help: 'Invoice, pelanggan, dan produk.' },
  { key: 'payroll', label: 'Gaji karyawan', help: 'Payroll dan absensi.' },
  { key: 'whatsapp', label: 'Chatbot WhatsApp', help: 'Pencatatan melalui WhatsApp.' },
  {
    key: 'marketplace',
    label: 'Marketplace',
    help: 'Koneksi toko dan analitik marketplace.',
  },
];

function formatRupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatLimit(value: number | null) {
  return value === null ? 'Tanpa batas' : new Intl.NumberFormat('id-ID').format(value);
}

export default function AdminPlansPage() {
  const { hasPermission } = useAdminAccess();
  const guardedFetch = useGuardedFetch();
  const canManagePlans = hasPermission('plans.manage');
  const [data, setData] = useState<PlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [editing, setEditing] = useState<PlanPrice | null>(null);
  const [priceModalError, setPriceModalError] = useState('');
  const [monthly, setMonthly] = useState('');
  const [yearly, setYearly] = useState('');
  const [mode, setMode] = useState<'now' | 'scheduled'>('now');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [saving, setSaving] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [tagline, setTagline] = useState('');
  const [badge, setBadge] = useState('');
  const [isVisible, setIsVisible] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [sortOrder, setSortOrder] = useState('1');
  const [entitlementEditing, setEntitlementEditing] =
    useState<PlanEntitlement | null>(null);
  const [entitlementModalError, setEntitlementModalError] = useState('');
  const [limitValues, setLimitValues] = useState<Record<LimitKey, string>>({
    transactionsPerMonth: '',
    maxAccounts: '',
    maxMembers: '',
    maxCustomCategories: '',
    maxAllocationCategories: '',
    maxMarketplaceConnections: '',
    maxCompaniesOwned: '',
  });
  const [unlimitedLimits, setUnlimitedLimits] = useState<Record<LimitKey, boolean>>({
    transactionsPerMonth: false,
    maxAccounts: false,
    maxMembers: false,
    maxCustomCategories: false,
    maxAllocationCategories: false,
    maxMarketplaceConnections: false,
    maxCompaniesOwned: false,
  });
  const [featureAccess, setFeatureAccess] = useState<Record<FeatureKey, boolean>>({
    custom_dashboard_period: false,
    export_reports: false,
    business_account_type: false,
    company_branding: false,
    debts: false,
    invoicing: false,
    payroll: false,
    whatsapp: false,
    marketplace: false,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/plans');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat plan');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat plan');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const closePriceModal = () => {
    setEditing(null);
    setPriceModalError('');
  };

  const closeEntitlementModal = () => {
    setEntitlementEditing(null);
    setEntitlementModalError('');
  };

  const openPriceForm = (plan: PlanPrice) => {
    setEditing(plan);
    setMonthly(String(plan.active?.monthlyAmount || ''));
    setYearly(String(plan.active?.yearlyAmount || ''));
    setMode('now');
    setEffectiveFrom('');
    setError('');
    setPriceModalError('');
  };

  const savePrice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setPriceModalError('');
    try {
      const res = await guardedFetch(`/api/admin/plans/${editing.plan}/prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthlyAmount: Number(monthly),
          yearlyAmount: Number(yearly),
          ...(mode === 'scheduled'
            ? { effectiveFrom: new Date(effectiveFrom).toISOString() }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan harga');
      closePriceModal();
      setFeedback(
        mode === 'scheduled'
          ? 'Harga baru berhasil dijadwalkan.'
          : 'Harga baru langsung aktif.'
      );
      await load();
    } catch (err) {
      setPriceModalError(err instanceof Error ? err.message : 'Gagal menyimpan harga');
    } finally {
      setSaving(false);
    }
  };

  const cancelScheduled = async (plan: PlanPrice, version: PriceVersion) => {
    if (
      !window.confirm(
        `Batalkan harga ${plan.label} yang berlaku ${formatDate(version.effectiveFrom)}?`
      )
    ) {
      return;
    }
    const res = await guardedFetch(`/api/admin/plans/${plan.plan}/prices/${version.id}`, {
      method: 'DELETE',
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Gagal membatalkan harga');
      return;
    }
    setFeedback('Harga terjadwal berhasil dibatalkan.');
    await load();
  };

  const openEntitlementForm = (entitlement: PlanEntitlement) => {
    const presentation = data?.presentations.find(
      (item) => item.plan === entitlement.plan
    );
    setEntitlementEditing(entitlement);
    setDisplayName(presentation?.displayName || entitlement.plan);
    setTagline(presentation?.tagline || '');
    setBadge(presentation?.badge || '');
    setIsVisible(presentation?.isVisible ?? true);
    setIsFeatured(presentation?.isFeatured ?? false);
    setSortOrder(String((presentation?.sortOrder ?? 0) + 1));
    setLimitValues(
      Object.fromEntries(
        LIMIT_FIELDS.map(({ key }) => [
          key,
          entitlement.limits[key] === null ? '' : String(entitlement.limits[key]),
        ])
      ) as Record<LimitKey, string>
    );
    setUnlimitedLimits(
      Object.fromEntries(
        LIMIT_FIELDS.map(({ key }) => [key, entitlement.limits[key] === null])
      ) as Record<LimitKey, boolean>
    );
    setFeatureAccess({ ...entitlement.limits.features });
    setError('');
    setEntitlementModalError('');
  };

  const saveEntitlements = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!entitlementEditing) return;

    const nextLimits = Object.fromEntries(
      LIMIT_FIELDS.map(({ key }) => [
        key,
        unlimitedLimits[key] ? null : Number(limitValues[key]),
      ])
    ) as Record<LimitKey, number | null>;
    const loweredLimits = LIMIT_FIELDS.filter(({ key }) => {
      const before = entitlementEditing.limits[key];
      const after = nextLimits[key];
      return (
        (before === null && after !== null) ||
        (before !== null && after !== null && after < before)
      );
    });
    const disabledFeatures = FEATURE_FIELDS.filter(
      ({ key }) => entitlementEditing.limits.features[key] && !featureAccess[key]
    );
    if (
      (loweredLimits.length || disabledFeatures.length) &&
      !window.confirm(
        'Anda menurunkan batas atau menonaktifkan fitur. Data tidak akan dihapus, tetapi resource berlebih dapat terkunci dan fitur langsung ditolak. Lanjutkan?'
      )
    ) {
      return;
    }

    setSaving(true);
    setEntitlementModalError('');
    try {
      const response = await guardedFetch(
        `/api/admin/plans/${entitlementEditing.plan}/entitlements`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            limits: nextLimits,
            features: featureAccess,
            presentation: {
              displayName,
              tagline,
              badge,
              isVisible,
              isFeatured,
              sortOrder: Number(sortOrder) - 1,
            },
          }),
        }
      );
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || 'Gagal menyimpan konfigurasi plan');
      }
      closeEntitlementModal();
      setFeedback(`Plan ${displayName.trim()} berhasil diperbarui.`);
      await load();
    } catch (err) {
      setEntitlementModalError(
        err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi plan'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-page">
      <div className="page-header admin-page-header">
        <div>
          <div className="admin-title-row">
            <CreditCard size={22} />
            <h1 className="page-title">Plan & Harga</h1>
          </div>
          <p>
            Atur informasi plan yang tampil ke pelanggan serta harga web bulanan dan
            tahunan.
          </p>
        </div>
      </div>

      {error ? <div className="alert alert-danger">{error}</div> : null}
      {feedback ? <div className="alert alert-success">{feedback}</div> : null}

      <div className="glass-card-static admin-store-notice">
        <Store size={18} />
        <span>
          {data?.storeNotice ||
            'Harga App Store dan Google Play dikelola di store masing-masing.'}
        </span>
      </div>

      {loading && !data ? (
        <div className="glass-card-static admin-empty">Memuat plan...</div>
      ) : (
        <>
          <section className="admin-plan-entitlement-section">
            <div className="admin-section-heading admin-plan-content-heading">
              <div>
                <ShieldCheck size={18} />
                <div>
                  <h2>Batas & akses sistem</h2>
                  <p>
                    Satu pengaturan untuk tampilan plan, kuota, dan akses fitur.
                    Landing page serta Billing mengikuti perubahan ini secara otomatis.
                  </p>
                </div>
              </div>
            </div>

            <div className="admin-plan-content-grid">
              {data?.entitlements.map((entitlement) => {
                const presentation = data.presentations.find(
                  (item) => item.plan === entitlement.plan
                );
                const activeFeatures = FEATURE_FIELDS.filter(
                  ({ key }) => entitlement.limits.features[key]
                ).length;
                return (
                  <article
                    className={[
                      'glass-card-static',
                      'admin-plan-entitlement-card',
                      presentation?.isFeatured ? 'is-featured' : '',
                      presentation && !presentation.isVisible ? 'is-hidden' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    key={entitlement.plan}
                  >
                    <div className="admin-plan-content-card-top">
                      <div>
                        <span className="admin-plan-code">{entitlement.plan}</span>
                        <h3>{presentation?.displayName || entitlement.plan}</h3>
                      </div>
                      <span
                        className={`badge ${
                          presentation?.isVisible ? 'badge-emerald' : 'badge-gray'
                        }`}
                      >
                        {presentation?.isVisible ? (
                          <>
                            <Eye size={12} /> Tampil
                          </>
                        ) : (
                          <>
                            <EyeOff size={12} /> Disembunyikan
                          </>
                        )}
                      </span>
                    </div>

                    {presentation?.badge ? (
                      <span className="admin-plan-marketing-badge">
                        <Sparkles size={13} /> {presentation.badge}
                      </span>
                    ) : null}
                    <p className="admin-plan-tagline">
                      {presentation?.tagline || 'Belum ada deskripsi plan.'}
                    </p>
                    <div className="admin-plan-content-meta">
                      <span>{activeFeatures}/{FEATURE_FIELDS.length} fitur aktif</span>
                      <span>Urutan {(presentation?.sortOrder ?? 0) + 1}</span>
                      {presentation?.isFeatured ? <span>Plan unggulan</span> : null}
                    </div>

                    <dl className="admin-plan-limit-summary">
                      <div>
                        <dt>Transaksi/bln</dt>
                        <dd>{formatLimit(entitlement.limits.transactionsPerMonth)}</dd>
                      </div>
                      <div>
                        <dt>Rekening</dt>
                        <dd>{formatLimit(entitlement.limits.maxAccounts)}</dd>
                      </div>
                      <div>
                        <dt>Anggota</dt>
                        <dd>{formatLimit(entitlement.limits.maxMembers)}</dd>
                      </div>
                      <div>
                        <dt>Kantong</dt>
                        <dd>{formatLimit(entitlement.limits.maxAllocationCategories)}</dd>
                      </div>
                      <div>
                        <dt>Toko</dt>
                        <dd>
                          {formatLimit(entitlement.limits.maxMarketplaceConnections)}
                        </dd>
                      </div>
                      <div>
                        <dt>Workspace</dt>
                        <dd>{formatLimit(entitlement.limits.maxCompaniesOwned)}</dd>
                      </div>
                    </dl>

                    {canManagePlans ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => openEntitlementForm(entitlement)}
                      >
                        <SlidersHorizontal size={15} /> Atur plan
                      </button>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>

          <section className="admin-plan-price-section">
            <div className="admin-section-heading admin-plan-content-heading">
              <div>
                <CreditCard size={18} />
                <div>
                  <h2>Harga web</h2>
                  <p>
                    Setiap perubahan membuat versi baru agar checkout lama tetap aman.
                  </p>
                </div>
              </div>
            </div>

            <div className="admin-price-grid">
              {data?.plans.map((plan) => (
                <article className="glass-card-static admin-price-card" key={plan.plan}>
                  <div className="admin-section-heading">
                    <div>
                      <CreditCard size={18} />
                      <h2>{plan.label}</h2>
                    </div>
                    <span className="badge badge-emerald">Aktif</span>
                  </div>
                  {plan.active ? (
                    <div className="admin-price-current">
                      <strong>
                        {formatRupiah(plan.active.monthlyAmount)}
                        <small>/bulan</small>
                      </strong>
                      <span>{formatRupiah(plan.active.yearlyAmount)} /tahun</span>
                      <small>Berlaku sejak {formatDate(plan.active.effectiveFrom)}</small>
                    </div>
                  ) : (
                    <p>Belum ada harga aktif.</p>
                  )}
                  {canManagePlans ? (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => openPriceForm(plan)}
                    >
                      <Plus size={16} /> Buat versi harga
                    </button>
                  ) : null}

                  <div className="admin-price-subsection">
                    <h3>
                      <CalendarClock size={16} /> Terjadwal
                    </h3>
                    {plan.scheduled.length ? (
                      plan.scheduled.map((version) => (
                        <div className="admin-price-version" key={version.id}>
                          <span>
                            <strong>
                              {formatRupiah(version.monthlyAmount)} /{' '}
                              {formatRupiah(version.yearlyAmount)}
                            </strong>
                            <small>Aktif {formatDate(version.effectiveFrom)}</small>
                          </span>
                          {canManagePlans ? (
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => cancelScheduled(plan, version)}
                              title="Batalkan"
                            >
                              <X size={16} />
                            </button>
                          ) : null}
                        </div>
                      ))
                    ) : (
                      <p className="admin-note">Tidak ada harga terjadwal.</p>
                    )}
                  </div>

                  <details className="admin-history">
                    <summary>
                      <History size={16} /> Riwayat ({plan.history.length})
                    </summary>
                    {plan.history.map((version) => (
                      <div className="admin-price-version" key={version.id}>
                        <span>
                          <strong>{formatRupiah(version.monthlyAmount)} /bulan</strong>
                          <small>
                            {formatDate(version.effectiveFrom)} ·{' '}
                            {version.canceledAt ? 'Dibatalkan' : 'Permanen'}
                          </small>
                        </span>
                      </div>
                    ))}
                  </details>
                </article>
              ))}
            </div>
          </section>
        </>
      )}

      {editing ? (
        <div className="modal-overlay" onClick={closePriceModal}>
          <form
            className="modal-content admin-price-modal"
            onSubmit={savePrice}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2>Harga baru {editing.label}</h2>
                <p>Versi aktif lama tetap tersimpan dalam histori.</p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={closePriceModal}
              >
                <X size={18} />
              </button>
            </div>
            <ModalErrorAlert error={priceModalError} />
            <label className="form-group">
              <span>Harga bulanan (IDR)</span>
              <input
                className="form-input"
                type="number"
                min="1"
                step="1"
                value={monthly}
                onChange={(event) => setMonthly(event.target.value)}
                required
              />
            </label>
            <label className="form-group">
              <span>Harga tahunan (IDR)</span>
              <input
                className="form-input"
                type="number"
                min="1"
                step="1"
                value={yearly}
                onChange={(event) => setYearly(event.target.value)}
                required
              />
            </label>
            <label className="form-group">
              <span>Waktu berlaku</span>
              <select
                className="form-input"
                value={mode}
                onChange={(event) =>
                  setMode(event.target.value as 'now' | 'scheduled')
                }
              >
                <option value="now">Berlaku langsung</option>
                <option value="scheduled">Jadwalkan</option>
              </select>
            </label>
            {mode === 'scheduled' ? (
              <label className="form-group">
                <span>Tanggal dan jam aktif</span>
                <input
                  className="form-input"
                  type="datetime-local"
                  value={effectiveFrom}
                  min={new Date().toISOString().slice(0, 16)}
                  onChange={(event) => setEffectiveFrom(event.target.value)}
                  required
                />
              </label>
            ) : null}
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closePriceModal}
              >
                Batal
              </button>
              <button className="btn btn-primary" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan versi harga'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {entitlementEditing ? (
        <div className="modal-overlay" onClick={closeEntitlementModal}>
          <form
            className="modal-content admin-plan-content-modal admin-entitlement-modal"
            onSubmit={saveEntitlements}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2>Atur plan {displayName || entitlementEditing.plan}</h2>
                <p>
                  Tampilan pelanggan, batas penggunaan, dan akses fitur disimpan
                  bersama.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={closeEntitlementModal}
              >
                <X size={18} />
              </button>
            </div>

            <ModalErrorAlert error={entitlementModalError} />

            <fieldset className="admin-plan-feature-editor admin-entitlement-fieldset">
              <legend>Tampilan di landing page &amp; Billing</legend>
              <div className="admin-plan-form-grid">
                <label className="form-group">
                  <span>Nama plan</span>
                  <input
                    className="form-input"
                    value={displayName}
                    maxLength={40}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                  />
                </label>
                <label className="form-group">
                  <span>Badge (opsional)</span>
                  <input
                    className="form-input"
                    value={badge}
                    maxLength={40}
                    placeholder="Contoh: Paling populer"
                    onChange={(event) => setBadge(event.target.value)}
                  />
                </label>
              </div>

              <label className="form-group">
                <span>Deskripsi singkat</span>
                <textarea
                  className="form-input admin-plan-tagline-input"
                  value={tagline}
                  maxLength={180}
                  rows={2}
                  onChange={(event) => setTagline(event.target.value)}
                  required
                />
                <small>{tagline.length}/180 karakter</small>
              </label>

              <div className="admin-plan-form-grid admin-plan-settings">
                <label className="form-group">
                  <span>Urutan tampil</span>
                  <input
                    className="form-input"
                    type="number"
                    min="1"
                    max="100"
                    value={sortOrder}
                    onChange={(event) => setSortOrder(event.target.value)}
                    required
                  />
                  <small>Angka 1 tampil paling awal.</small>
                </label>
                <div className="admin-plan-toggle-stack">
                  <label>
                    <input
                      type="checkbox"
                      checked={isVisible}
                      onChange={(event) => {
                        setIsVisible(event.target.checked);
                        if (!event.target.checked) setIsFeatured(false);
                      }}
                    />
                    <span>
                      <strong>Tampilkan plan</strong>
                      <small>Muncul di landing page dan Billing.</small>
                    </span>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={isFeatured}
                      onChange={(event) => {
                        setIsFeatured(event.target.checked);
                        if (event.target.checked) setIsVisible(true);
                      }}
                    />
                    <span>
                      <strong>Plan unggulan</strong>
                      <small>Memberi sorotan dan rekomendasi.</small>
                    </span>
                  </label>
                </div>
              </div>
            </fieldset>

            <div className="admin-entitlement-warning">
              <ShieldCheck size={18} />
              <span>
                Data yang sudah ada tidak pernah dihapus. Jika batas diturunkan,
                rekening, kategori, atau kantong yang melebihi batas dapat menjadi
                hanya-baca.
              </span>
            </div>

            <fieldset className="admin-plan-feature-editor admin-entitlement-fieldset">
              <legend>Batas penggunaan</legend>
              <div className="admin-entitlement-limit-grid">
                {LIMIT_FIELDS.map((field) => {
                  const minimum =
                    field.key === 'maxMembers' || field.key === 'maxCompaniesOwned'
                      ? 1
                      : 0;
                  return (
                    <div className="admin-entitlement-limit-item" key={field.key}>
                      <label>
                        <span>{field.label}</span>
                        <input
                          className="form-input"
                          type="number"
                          min={minimum}
                          max="10000000"
                          step="1"
                          value={limitValues[field.key]}
                          disabled={unlimitedLimits[field.key]}
                          onChange={(event) =>
                            setLimitValues((current) => ({
                              ...current,
                              [field.key]: event.target.value,
                            }))
                          }
                          required={!unlimitedLimits[field.key]}
                        />
                      </label>
                      <label className="admin-unlimited-toggle">
                        <input
                          type="checkbox"
                          checked={unlimitedLimits[field.key]}
                          onChange={(event) =>
                            setUnlimitedLimits((current) => ({
                              ...current,
                              [field.key]: event.target.checked,
                            }))
                          }
                        />
                        Tanpa batas
                      </label>
                      <small>{field.help}</small>
                    </div>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="admin-plan-feature-editor admin-entitlement-fieldset">
              <legend>Akses fitur sistem</legend>
              <div className="admin-entitlement-feature-grid">
                {FEATURE_FIELDS.map((field) => (
                  <label className="admin-entitlement-feature-item" key={field.key}>
                    <input
                      type="checkbox"
                      checked={featureAccess[field.key]}
                      onChange={(event) =>
                        setFeatureAccess((current) => ({
                          ...current,
                          [field.key]: event.target.checked,
                        }))
                      }
                    />
                    <span>
                      <strong>{field.label}</strong>
                      <small>{field.help}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closeEntitlementModal}
              >
                Batal
              </button>
              <button className="btn btn-primary" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan plan'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
