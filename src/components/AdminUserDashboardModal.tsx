'use client';

import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  DollarSign,
  LayoutDashboard,
  Wallet,
  X,
} from 'lucide-react';
import {
  formatCurrency,
  formatDate,
  getAccountTypeLabel,
  getPercentageChange,
} from '@/lib/utils';

type AdminUser = {
  id: string;
  name: string;
  email: string;
  memberships: Array<{
    companyId: string;
    companyName: string;
    accountType: string;
    role: string;
  }>;
};

type DashboardPayload = {
  user: { id: string; name: string; email: string };
  hasWorkspace: boolean;
  message?: string;
  membership?: {
    role: string;
    companyId: string;
    companyName: string;
    accountType: string;
  };
  companies?: Array<{
    companyId: string;
    companyName: string;
    accountType: string;
    role: string;
  }>;
  dashboard?: {
    company: {
      id: string;
      name: string;
      address: string | null;
      phone: string | null;
      accountType: string;
    } | null;
    totalIncome: number;
    totalExpense: number;
    profit: number;
    profitMargin: number;
    prevIncome: number;
    prevExpense: number;
    prevProfit: number;
    totalBalance: number;
    totalAllocated: number;
    transactionCount: number;
    periodLabel: string;
    accountBalances: { id: string; name: string; type: string; balance: number; color: string }[];
    monthlyTrend: { month: string; income: number; expense: number; profit: number }[];
    expenseByCategory: { name: string; value: number; color: string | null }[];
    recentTransactions: {
      id: string;
      date: string;
      description: string;
      amount: number;
      type: string;
      categoryName: string;
      categoryColor: string | null;
      accountName: string | null;
    }[];
    omzetAllocations: { name: string; pocketBalance?: number; amount?: number; color: string; percentage: number }[];
  };
};

export default function AdminUserDashboardModal({
  user,
  onClose,
  onOpenTransactions,
}: {
  user: AdminUser;
  onClose: () => void;
  onOpenTransactions?: (companyId: string, companyName: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');

  useEffect(() => {
    const initialCompanyId = user.memberships[0]?.companyId || '';
    setSelectedCompanyId(initialCompanyId);
  }, [user]);

  useEffect(() => {
    if (!selectedCompanyId && user.memberships.length === 0) {
      setLoading(false);
      setData({
        user: { id: user.id, name: user.name, email: user.email },
        hasWorkspace: false,
        message: 'User belum menyelesaikan onboarding',
      });
      return;
    }

    if (!selectedCompanyId) return;

    const fetchDashboard = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(
          `/api/admin/users/${user.id}/dashboard?companyId=${encodeURIComponent(selectedCompanyId)}`
        );
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(json.error || 'Gagal memuat ringkasan dashboard');
          setData(null);
          return;
        }
        setData(json);
      } catch {
        setError('Gagal memuat ringkasan dashboard');
        setData(null);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, [user, selectedCompanyId]);

  const dashboard = data?.dashboard;
  const incomeChange = dashboard
    ? getPercentageChange(dashboard.totalIncome, dashboard.prevIncome)
    : 0;
  const expenseChange = dashboard
    ? getPercentageChange(dashboard.totalExpense, dashboard.prevExpense)
    : 0;
  const profitChange = dashboard
    ? getPercentageChange(dashboard.profit, dashboard.prevProfit)
    : 0;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content admin-dashboard-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <LayoutDashboard size={20} style={{ color: 'var(--accent-primary)' }} />
              <h2 style={{ margin: 0 }}>Ringkasan Dashboard</h2>
            </div>
            <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              {user.name} · {user.email}
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body admin-dashboard-body">
          {user.memberships.length > 1 && (
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label" htmlFor="admin-dashboard-company">
                Perusahaan
              </label>
              <select
                id="admin-dashboard-company"
                className="form-select"
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
              >
                {user.memberships.map((membership) => (
                  <option key={membership.companyId} value={membership.companyId}>
                    {membership.companyName} ({membership.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          {loading ? (
            <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text-secondary)' }}>
              Memuat ringkasan dashboard...
            </div>
          ) : error ? (
            <div className="alert alert-danger">{error}</div>
          ) : !data?.hasWorkspace ? (
            <div className="empty-state" style={{ padding: '40px 0' }}>
              <p>{data?.message || 'User belum memiliki workspace.'}</p>
            </div>
          ) : dashboard ? (
            <>
              {dashboard.company && (
                <div className="glass-card-static" style={{ padding: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 12,
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--emerald)',
                      }}
                    >
                      <Building2 size={22} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{dashboard.company.name}</div>
                      <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                        {dashboard.periodLabel} · {dashboard.transactionCount} transaksi ·{' '}
                        {data.membership?.role}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="stats-grid admin-dashboard-stats">
                <div className="glass-card stat-card emerald">
                  <div className="stat-card-label">Pemasukan</div>
                  <div className="stat-card-value currency" style={{ color: 'var(--emerald)' }}>
                    {formatCurrency(dashboard.totalIncome)}
                  </div>
                  <div className={`stat-card-change ${incomeChange >= 0 ? 'positive' : 'negative'}`}>
                    {incomeChange >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                    {Math.abs(incomeChange).toFixed(1)}% vs bulan lalu
                  </div>
                </div>
                <div className="glass-card stat-card rose">
                  <div className="stat-card-label">Pengeluaran</div>
                  <div className="stat-card-value currency" style={{ color: 'var(--rose)' }}>
                    {formatCurrency(dashboard.totalExpense)}
                  </div>
                  <div className={`stat-card-change ${expenseChange <= 0 ? 'positive' : 'negative'}`}>
                    {expenseChange <= 0 ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />}
                    {Math.abs(expenseChange).toFixed(1)}% vs bulan lalu
                  </div>
                </div>
                <div className="glass-card stat-card blue">
                  <div className="stat-card-label">Selisih</div>
                  <div className="stat-card-value currency" style={{ color: 'var(--blue)' }}>
                    {formatCurrency(dashboard.profit)}
                  </div>
                  <div className={`stat-card-change ${profitChange >= 0 ? 'positive' : 'negative'}`}>
                    {profitChange >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                    {Math.abs(profitChange).toFixed(1)}% vs bulan lalu
                  </div>
                </div>
                <div className="glass-card stat-card purple">
                  <div className="stat-card-label">Margin</div>
                  <div className="stat-card-value currency" style={{ color: 'var(--purple)' }}>
                    {dashboard.profitMargin.toFixed(1)}%
                  </div>
                  <div className="stat-card-change">Dari pemasukan bulan ini</div>
                </div>
              </div>

              <div className="admin-dashboard-panels">
                <div className="glass-card-static" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <Wallet size={18} />
                    <strong>Saldo Rekening</strong>
                    <span className="currency" style={{ marginLeft: 'auto', color: 'var(--blue)' }}>
                      {formatCurrency(dashboard.totalBalance)}
                    </span>
                  </div>
                  {dashboard.accountBalances.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                      Belum ada rekening.
                    </p>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {dashboard.accountBalances.map((account) => (
                        <div
                          key={account.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 12,
                            fontSize: '0.875rem',
                            paddingBottom: 8,
                            borderBottom: '1px solid var(--border)',
                          }}
                        >
                          <span>
                            {account.name}{' '}
                            <span style={{ color: 'var(--text-tertiary)' }}>
                              ({getAccountTypeLabel(account.type)})
                            </span>
                          </span>
                          <span
                            className="currency"
                            style={{
                              fontWeight: 600,
                              color: account.balance >= 0 ? 'var(--emerald)' : 'var(--rose)',
                            }}
                          >
                            {formatCurrency(account.balance)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="glass-card-static" style={{ padding: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <DollarSign size={18} />
                    <strong>Kantong Alokasi</strong>
                    <span className="currency" style={{ marginLeft: 'auto', color: 'var(--blue)' }}>
                      {formatCurrency(dashboard.totalAllocated)}
                    </span>
                  </div>
                  {dashboard.omzetAllocations.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                      Belum ada kantong alokasi.
                    </p>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {dashboard.omzetAllocations.map((alloc, index) => (
                        <div
                          key={`${alloc.name}-${index}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 12,
                            fontSize: '0.875rem',
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: alloc.color,
                              }}
                            />
                            {alloc.name} ({alloc.percentage || 0}%)
                          </span>
                          <span className="currency" style={{ fontWeight: 600 }}>
                            {formatCurrency(alloc.pocketBalance ?? alloc.amount ?? 0)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="admin-dashboard-panels" style={{ marginTop: 16 }}>
                <div className="glass-card-static" style={{ padding: 16 }}>
                  <strong style={{ display: 'block', marginBottom: 12 }}>Tren 6 Bulan</strong>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {dashboard.monthlyTrend.map((month) => (
                      <div
                        key={month.month}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '72px 1fr 1fr 1fr',
                          gap: 8,
                          fontSize: '0.8rem',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{month.month}</span>
                        <span className="currency" style={{ color: 'var(--emerald)' }}>
                          +{formatCurrency(month.income)}
                        </span>
                        <span className="currency" style={{ color: 'var(--rose)' }}>
                          -{formatCurrency(month.expense)}
                        </span>
                        <span className="currency" style={{ color: 'var(--blue)' }}>
                          {formatCurrency(month.profit)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="glass-card-static" style={{ padding: 16 }}>
                  <strong style={{ display: 'block', marginBottom: 12 }}>Pengeluaran per Kategori</strong>
                  {dashboard.expenseByCategory.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                      Belum ada pengeluaran bulan ini.
                    </p>
                  ) : (
                    <div style={{ display: 'grid', gap: 8 }}>
                      {dashboard.expenseByCategory.slice(0, 6).map((category, index) => (
                        <div
                          key={`${category.name}-${index}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 12,
                            fontSize: '0.875rem',
                          }}
                        >
                          <span>{category.name}</span>
                          <span className="currency" style={{ fontWeight: 600 }}>
                            {formatCurrency(category.value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="glass-card-static" style={{ padding: 16, marginTop: 16 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                    marginBottom: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <strong>Transaksi Terakhir</strong>
                  {onOpenTransactions && selectedCompanyId && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        onOpenTransactions(
                          selectedCompanyId,
                          dashboard?.company?.name ||
                            user.memberships.find((m) => m.companyId === selectedCompanyId)
                              ?.companyName ||
                            'Workspace'
                        )
                      }
                    >
                      Lihat semua transaksi
                    </button>
                  )}
                </div>
                {dashboard.recentTransactions.length === 0 ? (
                  <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                    Belum ada transaksi.
                  </p>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table">
                      <tbody>
                        {dashboard.recentTransactions.map((tx) => (
                          <tr key={tx.id}>
                            <td style={{ width: 90, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                              {formatDate(tx.date).substring(0, 6)}
                            </td>
                            <td>
                              <div style={{ fontWeight: 500 }}>{tx.description}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                                {tx.categoryName}
                                {tx.accountName ? ` · ${tx.accountName}` : ''}
                              </div>
                            </td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontWeight: 600,
                                color: tx.type === 'INCOME' ? 'var(--emerald)' : 'var(--rose)',
                              }}
                              className="currency"
                            >
                              {tx.type === 'INCOME' ? '+' : '-'}
                              {formatCurrency(tx.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
