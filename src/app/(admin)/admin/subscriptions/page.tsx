'use client';

import { useCallback, useEffect, useState } from 'react';
import { CreditCard, Edit2, Search } from 'lucide-react';
import { formatDate } from '@/lib/utils';
import AdminSubscriptionModal, { type AdminCompanyRow } from '@/components/AdminSubscriptionModal';

function planBadgeClass(plan: string) {
  if (plan === 'BASIC') return 'badge-blue';
  if (plan === 'PRO') return 'badge-emerald';
  if (plan === 'BUSINESS') return 'badge-purple';
  return 'badge-amber';
}

function statusBadgeClass(status: string) {
  if (status === 'ACTIVE') return 'badge-emerald';
  if (status === 'TRIALING') return 'badge-blue';
  if (status === 'PAST_DUE') return 'badge-rose';
  return 'badge-amber';
}

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Aktif',
  TRIALING: 'Trial',
  PAST_DUE: 'Terlambat',
  CANCELED: 'Batal',
  EXPIRED: 'Expired',
};

export default function AdminSubscriptionsPage() {
  const [companies, setCompanies] = useState<AdminCompanyRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [editTarget, setEditTarget] = useState<AdminCompanyRow | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const fetchCompanies = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/companies?pageSize=100');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFeedback({ type: 'error', message: data.error || 'Gagal memuat data' });
        return;
      }
      const data = await res.json();
      setCompanies(Array.isArray(data) ? data : data.items || []);
    } catch {
      setFeedback({ type: 'error', message: 'Gagal memuat data' });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void fetchCompanies(), 0);
    return () => window.clearTimeout(timer);
  }, [fetchCompanies]);

  const filtered = companies.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.owner?.name.toLowerCase().includes(q) ||
      c.owner?.email.toLowerCase().includes(q) ||
      c.subscription.plan.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <CreditCard size={22} style={{ color: 'var(--accent-primary)' }} />
            <h1 className="page-title" style={{ margin: 0 }}>
              Kelola Langganan
            </h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            Atur paket, status, periode billing, dan trial setiap workspace
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-danger'}`}
          style={{ marginBottom: 20 }}
        >
          {feedback.message}
        </div>
      )}

      <div className="glass-card-static" style={{ padding: 20, marginBottom: 20 }}>
        <div style={{ position: 'relative', maxWidth: 360 }}>
          <Search
            size={18}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-tertiary)',
            }}
          />
          <input
            className="form-input"
            style={{ paddingLeft: 40 }}
            placeholder="Cari perusahaan, owner, atau paket..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="glass-card-static" style={{ padding: 0, overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
            Memuat data langganan...
          </div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
            {search ? 'Tidak ada perusahaan yang cocok.' : 'Belum ada perusahaan terdaftar.'}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Perusahaan</th>
                  <th>Owner</th>
                  <th>Paket</th>
                  <th>Status</th>
                  <th>Efektif</th>
                  <th>Periode / Trial</th>
                  <th style={{ width: 80 }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((company) => {
                  const sub = company.subscription;
                  const periodLabel = sub.trialEndsAt
                    ? `Trial: ${formatDate(sub.trialEndsAt)}`
                    : sub.currentPeriodEnd
                      ? `S/d ${formatDate(sub.currentPeriodEnd)}`
                      : '—';

                  return (
                    <tr key={company.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{company.name}</div>
                        <div style={{ color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>
                          {company.memberCount} anggota · {company.transactionCount} transaksi
                        </div>
                      </td>
                      <td>
                        {company.owner ? (
                          <div>
                            <div>{company.owner.name}</div>
                            <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                              {company.owner.email}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-tertiary)' }}>—</span>
                        )}
                      </td>
                      <td>
                        <span className={`badge ${planBadgeClass(sub.plan)}`}>{sub.planLabel}</span>
                      </td>
                      <td>
                        <span className={`badge ${statusBadgeClass(sub.status)}`}>
                          {STATUS_LABELS[sub.status] ?? sub.status}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${planBadgeClass(sub.effectivePlan)}`}>
                          {sub.effectivePlanLabel}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                        {periodLabel}
                        {sub.provider && (
                          <div style={{ color: 'var(--text-tertiary)', fontSize: '0.75rem' }}>
                            {sub.provider}
                          </div>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="Edit langganan"
                          onClick={() => setEditTarget(company)}
                        >
                          <Edit2 size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editTarget && (
        <AdminSubscriptionModal
          company={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            setFeedback({ type: 'success', message: 'Langganan berhasil diperbarui' });
            fetchCompanies();
          }}
        />
      )}
    </div>
  );
}
