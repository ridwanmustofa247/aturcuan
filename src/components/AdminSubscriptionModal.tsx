'use client';

import { useState } from 'react';
import { X, CalendarPlus } from 'lucide-react';
import { addDays, addMonths, addYears, format } from 'date-fns';
import { PLAN_LABELS } from '@/lib/subscription/plans';
import type { SubscriptionPlan, SubscriptionStatus } from '@/lib/subscription/types';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';

type CompanySubscription = {
  id: string | null;
  plan: string;
  planLabel: string;
  status: string;
  effectivePlan: SubscriptionPlan;
  effectivePlanLabel: string;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  trialUsedAt: string | null;
  provider: string | null;
};

export type AdminCompanyRow = {
  id: string;
  name: string;
  accountType: string;
  createdAt: string;
  owner: { id: string; name: string; email: string } | null;
  memberCount: number;
  transactionCount: number;
  accountCount: number;
  subscription: CompanySubscription;
};

type FormState = {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  currentPeriodEnd: string;
  trialEndsAt: string;
  resetTrialUsed: boolean;
  syncOwned: boolean;
  clearProvider: boolean;
};

const PLANS: SubscriptionPlan[] = ['FREE', 'BASIC', 'PRO', 'BUSINESS'];
const STATUSES: SubscriptionStatus[] = ['ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELED', 'EXPIRED'];

const STATUS_LABELS: Record<SubscriptionStatus, string> = {
  ACTIVE: 'Aktif',
  TRIALING: 'Trial',
  PAST_DUE: 'Terlambat bayar',
  CANCELED: 'Dibatalkan',
  EXPIRED: 'Kedaluwarsa',
};

function toDateInputValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return format(d, 'yyyy-MM-dd');
}

function endOfDayIso(dateStr: string): string | null {
  if (!dateStr) return null;
  return new Date(`${dateStr}T23:59:59.999`).toISOString();
}

function buildForm(sub: CompanySubscription): FormState {
  return {
    plan: (['BASIC', 'PRO', 'BUSINESS'].includes(sub.plan) ? sub.plan : 'FREE') as SubscriptionPlan,
    status: (STATUSES.includes(sub.status as SubscriptionStatus)
      ? sub.status
      : 'ACTIVE') as SubscriptionStatus,
    currentPeriodEnd: toDateInputValue(sub.currentPeriodEnd),
    trialEndsAt: toDateInputValue(sub.trialEndsAt),
    resetTrialUsed: false,
    syncOwned: true,
    clearProvider: false,
  };
}

function shiftPeriod(base: string, shift: (d: Date) => Date): string {
  const from = base ? new Date(`${base}T12:00:00`) : new Date();
  if (Number.isNaN(from.getTime())) return format(shift(new Date()), 'yyyy-MM-dd');
  return format(shift(from), 'yyyy-MM-dd');
}

export default function AdminSubscriptionModal({
  company,
  onClose,
  onSaved,
}: {
  company: AdminCompanyRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const guardedFetch = useGuardedFetch();
  const [form, setForm] = useState<FormState>(() => buildForm(company.subscription));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const showPeriodField =
    form.plan !== 'FREE' && form.status !== 'TRIALING' && form.status !== 'EXPIRED';
  const showTrialField = form.status === 'TRIALING' || Boolean(form.trialEndsAt);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        plan: form.plan,
        status: form.status,
        resetTrialUsed: form.resetTrialUsed,
        syncOwned: form.syncOwned,
        clearProvider: form.clearProvider,
        currentPeriodEnd: showPeriodField ? endOfDayIso(form.currentPeriodEnd) : null,
        trialEndsAt:
          form.status === 'TRIALING'
            ? endOfDayIso(form.trialEndsAt) ?? endOfDayIso(format(addDays(new Date(), 30), 'yyyy-MM-dd'))
            : form.trialEndsAt
              ? endOfDayIso(form.trialEndsAt)
              : null,
      };

      const res = await guardedFetch(`/api/admin/companies/${company.id}/subscription`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan langganan');
        return;
      }
      onSaved();
      onClose();
    } catch {
      setError('Gagal menyimpan langganan');
    } finally {
      setSaving(false);
    }
  };

  const sub = company.subscription;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        style={{ maxWidth: 560 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>Kelola Langganan</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div
              style={{
                marginBottom: 16,
                padding: 12,
                borderRadius: 8,
                background: 'var(--bg-tertiary)',
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{company.name}</div>
              {company.owner && (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Owner: {company.owner.name} ({company.owner.email})
                </div>
              )}
              <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginTop: 6 }}>
                Efektif: <strong>{sub.effectivePlanLabel}</strong>
                {sub.provider ? ` · provider ${sub.provider}` : ''}
                {sub.trialUsedAt
                  ? ` · trial dipakai ${new Date(sub.trialUsedAt).toLocaleDateString('id-ID')}`
                  : ' · trial belum dipakai'}
              </div>
            </div>

            {error && (
              <div className="alert alert-danger" style={{ marginBottom: 16 }}>
                {error}
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 12,
              }}
            >
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="sub-plan">
                  Paket
                </label>
                <select
                  id="sub-plan"
                  className="form-input"
                  value={form.plan}
                  onChange={(e) => {
                    const plan = e.target.value as SubscriptionPlan;
                    setForm((prev) => ({
                      ...prev,
                      plan,
                      ...(plan === 'FREE'
                        ? { currentPeriodEnd: '', status: prev.status === 'TRIALING' ? 'EXPIRED' : prev.status }
                        : prev.currentPeriodEnd
                          ? {}
                          : {
                              currentPeriodEnd: format(addMonths(new Date(), 1), 'yyyy-MM-dd'),
                              status: prev.status === 'EXPIRED' ? 'ACTIVE' : prev.status,
                            }),
                    }));
                  }}
                >
                  {PLANS.map((plan) => (
                    <option key={plan} value={plan}>
                      {PLAN_LABELS[plan]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" htmlFor="sub-status">
                  Status
                </label>
                <select
                  id="sub-status"
                  className="form-input"
                  value={form.status}
                  onChange={(e) => {
                    const status = e.target.value as SubscriptionStatus;
                    setForm((prev) => ({
                      ...prev,
                      status,
                      ...(status === 'TRIALING'
                        ? {
                            plan: prev.plan === 'FREE' ? 'PRO' : prev.plan,
                            trialEndsAt:
                              prev.trialEndsAt || format(addDays(new Date(), 30), 'yyyy-MM-dd'),
                            currentPeriodEnd: '',
                          }
                        : {}),
                      ...(status === 'ACTIVE' && prev.plan !== 'FREE' && !prev.currentPeriodEnd
                        ? { currentPeriodEnd: format(addMonths(new Date(), 1), 'yyyy-MM-dd') }
                        : {}),
                    }));
                  }}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {showPeriodField && (
              <div className="form-group" style={{ marginTop: 16 }}>
                <label className="form-label" htmlFor="sub-period-end">
                  Periode berakhir
                </label>
                <input
                  id="sub-period-end"
                  type="date"
                  className="form-input"
                  value={form.currentPeriodEnd}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, currentPeriodEnd: e.target.value }))
                  }
                  required={form.status === 'ACTIVE' && form.plan !== 'FREE'}
                />
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        currentPeriodEnd: shiftPeriod(prev.currentPeriodEnd, (d) => addMonths(d, 1)),
                      }))
                    }
                  >
                    <CalendarPlus size={14} /> +1 bulan
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        currentPeriodEnd: shiftPeriod(prev.currentPeriodEnd, (d) => addMonths(d, 3)),
                      }))
                    }
                  >
                    +3 bulan
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        currentPeriodEnd: shiftPeriod(prev.currentPeriodEnd, (d) => addYears(d, 1)),
                      }))
                    }
                  >
                    +1 tahun
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setForm((prev) => ({ ...prev, currentPeriodEnd: '' }))}
                  >
                    Kosongkan
                  </button>
                </div>
                <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
                  Setelah tanggal ini, akses efektif turun ke Free (kecuali diperpanjang).
                </p>
              </div>
            )}

            {showTrialField && (
              <div className="form-group" style={{ marginTop: 16 }}>
                <label className="form-label" htmlFor="sub-trial-end">
                  Trial berakhir
                </label>
                <input
                  id="sub-trial-end"
                  type="date"
                  className="form-input"
                  value={form.trialEndsAt}
                  onChange={(e) => setForm((prev) => ({ ...prev, trialEndsAt: e.target.value }))}
                  required={form.status === 'TRIALING'}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        trialEndsAt: format(addDays(new Date(), 7), 'yyyy-MM-dd'),
                      }))
                    }
                  >
                    +7 hari dari hari ini
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        trialEndsAt: format(addDays(new Date(), 30), 'yyyy-MM-dd'),
                      }))
                    }
                  >
                    +30 hari
                  </button>
                  {form.status !== 'TRIALING' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setForm((prev) => ({ ...prev, trialEndsAt: '' }))}
                    >
                      Hapus tanggal trial
                    </button>
                  )}
                </div>
              </div>
            )}

            <div
              style={{
                marginTop: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  cursor: 'pointer',
                  color: 'var(--text-secondary)',
                  fontSize: '0.875rem',
                }}
              >
                <input
                  type="checkbox"
                  checked={form.syncOwned}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, syncOwned: e.target.checked }))
                  }
                  style={{ marginTop: 3 }}
                />
                <span>
                  Terapkan ke semua workspace milik owner
                  <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
                    Billing per-owner: paket Business/Pro ikut ke workspace lain yang dimiliki.
                  </span>
                </span>
              </label>

              {sub.trialUsedAt && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    cursor: 'pointer',
                    color: 'var(--text-secondary)',
                    fontSize: '0.875rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.resetTrialUsed}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, resetTrialUsed: e.target.checked }))
                    }
                    style={{ marginTop: 3 }}
                  />
                  <span>Reset flag trial (izinkan trial ulang)</span>
                </label>
              )}

              {sub.provider && sub.provider !== 'manual' && (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    cursor: 'pointer',
                    color: 'var(--text-secondary)',
                    fontSize: '0.875rem',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={form.clearProvider}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, clearProvider: e.target.checked }))
                    }
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    Tandai sebagai manual
                    <span
                      style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-tertiary)' }}
                    >
                      Hapus ikatan provider saat ini ({sub.provider}).
                    </span>
                  </span>
                </label>
              )}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Langganan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
