'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowUpRight,
  RefreshCw,
  Undo2,
  UserRound,
} from 'lucide-react';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';
import { formatCurrency } from '@/lib/utils';

type ActivityKind = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'ACTIVITY';
type ActivityFilter = 'ALL' | ActivityKind;

type ActivityItem = {
  id: string;
  kind: ActivityKind;
  title: string;
  description: string;
  amount: number;
  activityAt: string;
  transactionDate: string;
  categoryName: string | null;
  categoryColor: string | null;
  accountName: string | null;
  fromAccountName: string | null;
  toAccountName: string | null;
  actorName: string | null;
  actorRole: string | null;
  sourceActivityId: string | null;
  canRestore: boolean;
  restored: boolean;
  restoreUnavailableReason: string | null;
};

type ActivityResponse = { items: ActivityItem[] };

const FILTERS: Array<{ value: ActivityFilter; label: string }> = [
  { value: 'ALL', label: 'Semua' },
  { value: 'INCOME', label: 'Pemasukan' },
  { value: 'EXPENSE', label: 'Pengeluaran' },
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'ACTIVITY', label: 'Lainnya' },
];

const MEMBER_ROLE_LABELS: Record<string, string> = {
  OWNER: 'Pemilik',
  ADMIN: 'Admin',
  STAFF: 'Staf',
  VIEWER: 'Viewer',
};

function memberRoleLabel(role: string) {
  return MEMBER_ROLE_LABELS[role] || role;
}

function formatActivityTime(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatTransactionDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
}

function kindMeta(kind: ActivityKind) {
  if (kind === 'INCOME') {
    return {
      icon: ArrowDownLeft,
      label: 'Pemasukan',
      color: 'var(--emerald)',
      background: 'var(--emerald-bg, rgba(16,185,129,0.12))',
      amountPrefix: '+',
    };
  }
  if (kind === 'EXPENSE') {
    return {
      icon: ArrowUpRight,
      label: 'Pengeluaran',
      color: 'var(--rose)',
      background: 'var(--rose-bg, rgba(244,63,94,0.12))',
      amountPrefix: '-',
    };
  }
  if (kind === 'TRANSFER') {
    return {
      icon: ArrowRightLeft,
      label: 'Transfer',
      color: 'var(--blue)',
      background: 'var(--blue-bg, rgba(59,130,246,0.12))',
      amountPrefix: '-',
    };
  }
  return {
    icon: Activity,
    label: 'Aktivitas',
    color: 'var(--purple)',
    background: 'rgba(139,92,246,0.12)',
    amountPrefix: '',
  };
}

export default function ActivityPage() {
  const guardedFetch = useGuardedFetch();
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [filter, setFilter] = useState<ActivityFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreErrorId, setRestoreErrorId] = useState<string | null>(null);

  const loadActivity = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const response = await fetch('/api/activity?limit=80', { cache: 'no-store' });
      const payload = (await response.json().catch(() => null)) as ActivityResponse | { error?: string } | null;
      if (!response.ok) throw new Error(payload && 'error' in payload ? payload.error : 'Gagal memuat aktivitas');
      setItems((payload as ActivityResponse).items || []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal memuat aktivitas');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const restoreActivity = useCallback(async (item: ActivityItem) => {
    if (!item.canRestore || !item.sourceActivityId) return;
    const confirmed = window.confirm(
      'Pulihkan data ini? Saldo dan laporan akan dikembalikan seperti sebelum dihapus.'
    );
    if (!confirmed) return;

    setRestoringId(item.id);
    setRestoreError(null);
    setRestoreErrorId(null);
    try {
      const response = await guardedFetch(`/api/activity/${item.sourceActivityId}/restore`, {
        method: 'POST',
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'Gagal memulihkan data');
      await loadActivity(true);
    } catch (reason) {
      setRestoreErrorId(item.id);
      setRestoreError(reason instanceof Error ? reason.message : 'Gagal memulihkan data');
    } finally {
      setRestoringId(null);
    }
  }, [guardedFetch, loadActivity]);

  useEffect(() => {
    // The initial fetch intentionally hydrates this client-only activity feed.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadActivity();
  }, [loadActivity]);

  const filteredItems = useMemo(
    () => (filter === 'ALL' ? items : items.filter((item) => item.kind === filter)),
    [filter, items]
  );
  const incomeCount = items.filter((item) => item.kind === 'INCOME').length;
  const expenseCount = items.filter((item) => item.kind === 'EXPENSE').length;
  const transferCount = items.filter((item) => item.kind === 'TRANSFER').length;
  const activityCount = items.filter((item) => item.kind === 'ACTIVITY').length;

  return (
    <div className="activity-page">
      <div className="page-header">
        <div>
          <div className="page-kicker">RIWAYAT WORKSPACE</div>
          <h1 className="page-title">Log Aktivitas</h1>
          <p className="page-subtitle">
            Pantau perubahan data dan lihat anggota yang mengerjakannya dalam satu alur.
          </p>
        </div>
        <DashboardHeaderActions>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void loadActivity(true)}
            disabled={loading || refreshing}
          >
            <RefreshCw size={17} className={refreshing ? 'spin' : undefined} />
            <span className="dashboard-header-action-label" data-mobile-label="Segarkan">
              Segarkan
            </span>
          </button>
        </DashboardHeaderActions>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        {[
          { label: 'Total aktivitas', value: items.length, color: 'var(--blue)', icon: Activity },
          { label: 'Pemasukan', value: incomeCount, color: 'var(--emerald)', icon: ArrowDownLeft },
          { label: 'Pengeluaran', value: expenseCount, color: 'var(--rose)', icon: ArrowUpRight },
          { label: 'Transfer', value: transferCount, color: 'var(--purple)', icon: ArrowRightLeft },
          { label: 'Lainnya', value: activityCount, color: 'var(--purple)', icon: Activity },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="glass-card" style={{ padding: '15px 16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{stat.label}</span>
                <Icon size={16} style={{ color: stat.color }} />
              </div>
              <strong style={{ display: 'block', marginTop: 8, fontSize: '1.35rem', color: stat.color }}>
                {stat.value}
              </strong>
            </div>
          );
        })}
      </div>

      <section className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            padding: '16px 18px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1rem' }}>Aktivitas terbaru</h2>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
              Diurutkan dari aktivitas yang paling baru.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Filter aktivitas">
            {FILTERS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`btn btn-sm ${filter === option.value ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFilter(option.value)}
                role="tab"
                aria-selected={filter === option.value}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="empty-state" style={{ padding: 52 }}>Memuat aktivitas…</div>
        ) : error ? (
          <div className="empty-state" style={{ padding: 52 }}>
            <p style={{ margin: '0 0 14px' }}>{error}</p>
            <button type="button" className="btn btn-secondary" onClick={() => void loadActivity()}>
              Coba lagi
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="empty-state" style={{ padding: 58 }}>
            <Activity size={28} style={{ color: 'var(--text-muted)', marginBottom: 10 }} />
            <p style={{ margin: 0 }}>Belum ada aktivitas untuk filter ini.</p>
          </div>
        ) : (
          <div style={{ padding: '4px 18px 10px' }}>
            {filteredItems.map((item, index) => {
              const meta = kindMeta(item.kind);
              const Icon = meta.icon;
              const detail = item.kind === 'TRANSFER'
                ? `${item.fromAccountName || 'Rekening sumber'} → ${item.toAccountName || 'Rekening tujuan'}`
                : [item.categoryName, item.accountName].filter(Boolean).join(' · ');
              return (
                <div
                  key={item.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '34px minmax(0, 1fr) auto',
                    gap: 12,
                    alignItems: 'start',
                    padding: '15px 0',
                    borderBottom: index === filteredItems.length - 1 ? 'none' : '1px solid var(--border)',
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      display: 'grid',
                      placeItems: 'center',
                      borderRadius: 10,
                      color: meta.color,
                      background: item.categoryColor ? `${item.categoryColor}20` : meta.background,
                    }}
                  >
                    <Icon size={17} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.88rem' }}>{item.title}</strong>
                      <span className="badge" style={{ color: meta.color, background: meta.background }}>
                        {meta.label}
                      </span>
                    </div>
                    <div style={{ marginTop: 4, fontSize: '0.82rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.description || 'Tanpa keterangan'}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 5, fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      <span>{formatActivityTime(item.activityAt)}</span>
                      <span>· Tanggal transaksi {formatTransactionDate(item.transactionDate)}</span>
                      {detail ? <span>· {detail}</span> : null}
                    </div>
                    {item.actorName ? (
                      <div
                        className="activity-actor-chip"
                        aria-label={'Dikerjakan oleh ' + item.actorName}
                      >
                        <span className="activity-actor-avatar" aria-hidden="true">
                          <UserRound size={12} strokeWidth={2.2} />
                        </span>
                        <span className="activity-actor-copy">
                          Dikerjakan oleh <strong>{item.actorName}</strong>
                        </span>
                        {item.actorRole ? (
                          <span className="activity-actor-role">
                            {memberRoleLabel(item.actorRole)}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="activity-item-actions">
                    <strong style={{ color: meta.color, fontSize: '0.88rem' }}>
                      {meta.amountPrefix}{formatCurrency(Math.abs(item.amount))}
                    </strong>
                    {item.restored ? (
                      <span className="activity-restored-badge">Sudah dipulihkan</span>
                    ) : null}
                    {item.restoreUnavailableReason ? (
                      <span
                        className="activity-restore-unavailable"
                        title={item.restoreUnavailableReason}
                      >
                        Tidak dapat dipulihkan otomatis
                      </span>
                    ) : null}
                    {item.canRestore ? (
                      <button
                        type="button"
                        className="activity-restore-button"
                        onClick={() => void restoreActivity(item)}
                        disabled={restoringId === item.id}
                        aria-label={`Pulihkan ${item.title.toLowerCase()}`}
                      >
                        <Undo2 size={13} />
                        {restoringId === item.id ? 'Memulihkan…' : 'Pulihkan'}
                      </button>
                    ) : null}
                    {restoreError && restoreErrorId === item.id && restoringId === null && item.canRestore ? (
                      <span className="activity-restore-error">{restoreError}</span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
