'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { PLAN_LABELS } from '@/lib/subscription/plans';
import type { SubscriptionPlan, SubscriptionStatus } from '@/lib/subscription/types';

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
  trialEndsAt: string;
  resetTrialUsed: boolean;
};

const PLANS: SubscriptionPlan[] = ['FREE', 'PRO', 'BUSINESS'];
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
  return d.toISOString().slice(0, 10);
}

function buildForm(sub: CompanySubscription): FormState {
  return {
    plan: (sub.plan === 'PRO' || sub.plan === 'BUSINESS' ? sub.plan : 'FREE') as SubscriptionPlan,
    status: (STATUSES.includes(sub.status as SubscriptionStatus)
      ? sub.status
      : 'ACTIVE') as SubscriptionStatus,
    trialEndsAt: toDateInputValue(sub.trialEndsAt),
    resetTrialUsed: false,
  };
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
  const [form, setForm] = useState<FormState>(() => buildForm(company.subscription));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(buildForm(company.subscription));
    setError(null);
  }, [company]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        plan: form.plan,
        status: form.status,
        resetTrialUsed: form.resetTrialUsed,
      };
      if (form.status === 'TRIALING' && form.trialEndsAt) {
        body.trialEndsAt = new Date(`${form.trialEndsAt}T23:59:59`).toISOString();
      }

      const res = await fetch(`/api/admin/companies/${company.id}/subscription`, {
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
      <div className="modal-content" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Kelola Langganan</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div style={{ marginBottom: 16, padding: 12, borderRadius: 8, background: 'var(--bg-tertiary)' }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>{company.name}</div>
              {company.owner && (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Owner: {company.owner.name} ({company.owner.email})
                </div>
              )}
              <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginTop: 6 }}>
                Efektif saat ini: <strong>{sub.effectivePlanLabel}</strong>
                {sub.provider && ` · via ${sub.provider}`}
              </div>
            </div>

            {error && (
              <div className="alert alert-danger" style={{ marginBottom: 16 }}>
                {error}
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="sub-plan">
                Paket
              </label>
              <select
                id="sub-plan"
                className="form-input"
                value={form.plan}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, plan: e.target.value as SubscriptionPlan }))
                }
              >
                {PLANS.map((plan) => (
                  <option key={plan} value={plan}>
                    {PLAN_LABELS[plan]}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="sub-status">
                Status
              </label>
              <select
                id="sub-status"
                className="form-input"
                value={form.status}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, status: e.target.value as SubscriptionStatus }))
                }
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>

            {form.status === 'TRIALING' && (
              <div className="form-group">
                <label className="form-label" htmlFor="sub-trial-end">
                  Trial berakhir
                </label>
                <input
                  id="sub-trial-end"
                  type="date"
                  className="form-input"
                  value={form.trialEndsAt}
                  onChange={(e) => setForm((prev) => ({ ...prev, trialEndsAt: e.target.value }))}
                />
                <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: 'var(--text-tertiary)' }}>
                  Kosongkan untuk otomatis +30 hari dari hari ini.
                </p>
              </div>
            )}

            {sub.trialUsedAt && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  cursor: 'pointer',
                  color: 'var(--text-secondary)',
                  marginBottom: 8,
                }}
              >
                <input
                  type="checkbox"
                  checked={form.resetTrialUsed}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, resetTrialUsed: e.target.checked }))
                  }
                />
                Reset flag trial (izinkan trial ulang)
              </label>
            )}

            {(sub.currentPeriodEnd || sub.trialEndsAt) && (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', lineHeight: 1.6 }}>
                {sub.currentPeriodEnd && (
                  <div>Periode berakhir: {new Date(sub.currentPeriodEnd).toLocaleDateString('id-ID')}</div>
                )}
                {sub.trialEndsAt && (
                  <div>Trial berakhir: {new Date(sub.trialEndsAt).toLocaleDateString('id-ID')}</div>
                )}
              </div>
            )}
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
