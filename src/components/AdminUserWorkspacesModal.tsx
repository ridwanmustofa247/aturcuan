'use client';

import { Building2, Crown, Shield, Users, Wallet, X } from 'lucide-react';
import { formatDate } from '@/lib/utils';

export type AdminUserMembership = {
  role: string;
  companyId: string;
  companyName: string;
  accountType: string;
  createdAt?: string;
  memberCount?: number;
  accountCount?: number;
  transactionCount?: number;
  plan?: string;
  planLabel?: string;
  effectivePlan?: string;
  effectivePlanLabel?: string;
  subscriptionStatus?: string;
  currentPeriodEnd?: string | null;
  trialEndsAt?: string | null;
};

export type AdminUserWorkspacesTarget = {
  id: string;
  name: string;
  email: string;
  memberships: AdminUserMembership[];
};

const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  STAFF: 'Staff',
};

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Aktif',
  TRIALING: 'Trial',
  PAST_DUE: 'Terlambat',
  CANCELED: 'Batal',
  EXPIRED: 'Expired',
};

function planBadgeClass(plan: string) {
  if (plan === 'BASIC') return 'badge-blue';
  if (plan === 'PRO') return 'badge-emerald';
  if (plan === 'BUSINESS') return 'badge-purple';
  return 'badge-amber';
}

export default function AdminUserWorkspacesModal({
  user,
  onClose,
  onOpenDashboard,
  onOpenTransactions,
}: {
  user: AdminUserWorkspacesTarget;
  onClose: () => void;
  onOpenDashboard?: (companyId: string) => void;
  onOpenTransactions?: (companyId: string, companyName: string) => void;
}) {
  const owned = user.memberships.filter((m) => m.role === 'OWNER').length;
  const joined = user.memberships.length - owned;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        style={{ maxWidth: 720 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Building2 size={20} style={{ color: 'var(--accent-primary)' }} />
              <h2 style={{ margin: 0 }}>Workspace User</h2>
            </div>
            <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              {user.name} · {user.email}
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              marginBottom: 16,
              fontSize: '0.85rem',
              color: 'var(--text-secondary)',
            }}
          >
            <span>
              <strong style={{ color: 'var(--text-primary)' }}>{user.memberships.length}</strong>{' '}
              workspace
            </span>
            <span>·</span>
            <span>{owned} dimiliki</span>
            <span>·</span>
            <span>{joined} sebagai anggota</span>
          </div>

          {user.memberships.length === 0 ? (
            <div className="empty-state" style={{ padding: '32px 0' }}>
              <p>User belum memiliki workspace / belum onboarding.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {user.memberships.map((ws) => (
                <div
                  key={ws.companyId}
                  className="glass-card-static"
                  style={{ padding: 16 }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 12,
                      alignItems: 'flex-start',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: '1.05rem',
                          wordBreak: 'break-word',
                        }}
                      >
                        {ws.companyName}
                      </div>
                      <div
                        style={{
                          marginTop: 4,
                          fontSize: '0.8rem',
                          color: 'var(--text-tertiary)',
                          fontFamily: 'ui-monospace, monospace',
                        }}
                      >
                        ID: {ws.companyId}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className="badge">
                        {ws.accountType === 'INDIVIDUAL' ? 'Individu' : 'Bisnis'}
                      </span>
                      <span className="badge badge-blue">
                        {ROLE_LABELS[ws.role] ?? ws.role}
                      </span>
                      <span className={`badge ${planBadgeClass(ws.effectivePlan || ws.plan || 'FREE')}`}>
                        {ws.effectivePlanLabel || ws.planLabel || 'Free'}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                      gap: 12,
                      marginTop: 14,
                      fontSize: '0.85rem',
                    }}
                  >
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Status sub</div>
                      <div style={{ fontWeight: 600 }}>
                        {STATUS_LABELS[ws.subscriptionStatus || ''] ?? ws.subscriptionStatus ?? '—'}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Periode / trial</div>
                      <div style={{ fontWeight: 600 }}>
                        {ws.trialEndsAt
                          ? `Trial s/d ${formatDate(ws.trialEndsAt)}`
                          : ws.currentPeriodEnd
                            ? `S/d ${formatDate(ws.currentPeriodEnd)}`
                            : '—'}
                      </div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Dibuat</div>
                      <div style={{ fontWeight: 600 }}>
                        {ws.createdAt ? formatDate(ws.createdAt) : '—'}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 14,
                      marginTop: 12,
                      fontSize: '0.85rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Users size={14} /> {ws.memberCount ?? 0} anggota
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Wallet size={14} /> {ws.accountCount ?? 0} rekening
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Shield size={14} /> {ws.transactionCount ?? 0} transaksi
                    </span>
                    {ws.role === 'OWNER' && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Crown size={14} /> Dimiliki user ini
                      </span>
                    )}
                  </div>

                  {(onOpenDashboard || onOpenTransactions) && (
                    <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {onOpenDashboard && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onOpenDashboard(ws.companyId)}
                        >
                          Ringkasan dashboard
                        </button>
                      )}
                      {onOpenTransactions && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => onOpenTransactions(ws.companyId, ws.companyName)}
                        >
                          Lihat transaksi
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
