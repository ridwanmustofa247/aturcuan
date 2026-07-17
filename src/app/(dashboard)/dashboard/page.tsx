'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Percent,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  Building2,
  User,
  MapPin,
  Phone,
  HandCoins,
  Lightbulb,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { formatCurrency, getPercentageChange, formatDate, getAccountTypeLabel } from '@/lib/utils';
import DashboardPeriodFilter, {
  buildDashboardPeriodQuery,
  loadStoredPeriod,
} from '@/components/DashboardPeriodFilter';
import type { DashboardPeriodInput } from '@/lib/dashboard-period';
import ProductTour from '@/components/ProductTour';

interface DashboardData {
  company: {
    id: string;
    name: string;
    displayName?: string;
    accountType?: string;
    address: string | null;
    phone: string | null;
    logo: string | null;
    avatar?: string | null;
  } | null;
  totalIncome: number;
  totalExpense: number;
  profit: number;
  profitMargin: number;
  prevIncome: number;
  prevExpense: number;
  prevProfit: number;
  monthlyTrend: { month: string; income: number; expense: number; profit: number }[];
  expenseByCategory: { name: string; value: number; color: string }[];
  omzetAllocations: {
    id?: string;
    name: string;
    kind?: string;
    percentage: number;
    sharePercent?: number;
    amount: number;
    pocketBalance?: number;
    monthIn?: number;
    monthOut?: number;
    color: string;
    accountId?: string | null;
    accountName?: string | null;
    accountBalance?: number | null;
    difference?: number | null;
    incomeTarget?: number;
    incomeNet?: number;
    incomeSelisih?: number;
    allocationGroupId?: string | null;
    group?: { id: string; name: string; color: string | null; sortOrder: number } | null;
  }[];
  totalAllocated: number;
  unallocated: number;
  accountBalances: {
    id: string;
    name: string;
    type: string;
    balance: number;
    color: string;
    accountGroupId?: string | null;
    group?: { id: string; name: string; color: string | null; sortOrder: number } | null;
  }[];
  totalBalance: number;
  totalsMismatch?: boolean;
  allocationBalanceMismatch?: boolean;
  transferRecommendationCount?: number;
  showAllocationTransferAlert?: boolean;
  recentTransactions: {
    id: string;
    date: string;
    description: string;
    amount: number;
    type: string;
    categoryName: string;
    categoryColor: string;
    accountName: string | null;
  }[];
  periodLabel?: string;
  comparePeriodLabel?: string;
  trendTitle?: string;
  outstandingUtang?: number;
  outstandingPiutang?: number;
  canUseDebts?: boolean;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<DashboardPeriodInput | null>(null);

  useEffect(() => {
    setPeriod(loadStoredPeriod());
  }, []);

  const fetchDashboard = useCallback(async () => {
    if (!period) return;
    try {
      setError('');
      const query = buildDashboardPeriodQuery(period);
      const res = await fetch(`/api/dashboard?${query}`);
      if (res.ok) {
        const json = await res.json();
        setData({
          ...json,
          omzetAllocations: json.omzetAllocations || [],
          accountBalances: json.accountBalances || [],
          expenseByCategory: json.expenseByCategory || [],
          recentTransactions: json.recentTransactions || [],
          monthlyTrend: json.monthlyTrend || [],
          totalAllocated: json.totalAllocated || 0,
          unallocated: json.unallocated || 0,
          totalBalance: json.totalBalance || 0,
          totalsMismatch: json.totalsMismatch || false,
          allocationBalanceMismatch: json.allocationBalanceMismatch || false,
          transferRecommendationCount: json.transferRecommendationCount || 0,
          showAllocationTransferAlert: json.showAllocationTransferAlert || false,
        });
      } else if (res.status === 401) {
        setError('Sesi login berakhir. Silakan masuk kembali.');
      } else {
        const body = await res.json().catch(() => null);
        setError(body?.error || 'Gagal memuat dashboard. Silakan coba lagi.');
      }
    } catch (err) {
      console.error('Failed to fetch dashboard data', err);
      setError('Gagal memuat dashboard. Silakan coba lagi.');
    } finally {
      setIsLoading(false);
    }
  }, [period]);

  useEffect(() => {
    if (!period) return;
    setIsLoading(true);
    fetchDashboard();

    const onRefresh = () => fetchDashboard();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onRefresh();
    };
    window.addEventListener('focus', onRefresh);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('focus', onRefresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchDashboard]);

  const handlePeriodChange = (next: DashboardPeriodInput) => {
    setPeriod(next);
  };

  if (!period || isLoading) {
    return (
      <div>
        <div className="page-header">
          <div>
            <div className="skeleton" style={{ width: '200px', height: '36px', marginBottom: '8px' }}></div>
            <div className="skeleton" style={{ width: '150px', height: '20px' }}></div>
          </div>
          {period && <DashboardPeriodFilter value={period} onChange={handlePeriodChange} />}
        </div>
        <div className="stats-grid">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glass-card stat-card skeleton" style={{ height: '140px' }}></div>
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Dashboard</h1>
            <p className="page-subtitle">Ringkasan keuangan</p>
          </div>
          {period && <DashboardPeriodFilter value={period} onChange={handlePeriodChange} />}
        </div>
        <div className="alert alert-danger">
          {error || 'Data dashboard tidak tersedia.'}
          <button className="btn btn-secondary btn-sm" style={{ marginLeft: '12px' }} onClick={fetchDashboard}>
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  const incomeChange = getPercentageChange(data.totalIncome, data.prevIncome);
  const expenseChange = getPercentageChange(data.totalExpense, data.prevExpense);
  const profitChange = getPercentageChange(data.profit, data.prevProfit);

  const CustomTooltip = ({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) => {
    if (active && payload && payload.length) {
      return (
        <div style={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border)', padding: '12px', borderRadius: '8px' }}>
          <p style={{ margin: '0 0 8px 0', fontWeight: 600 }}>{label}</p>
          {payload.map((p, i) => (
            <p key={i} style={{ color: p.color, margin: '4px 0', fontSize: '0.875rem' }}>
              {p.name}: {formatCurrency(p.value)}
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  const allocationPieData = (data.omzetAllocations || []).filter(
    (a) => (a.pocketBalance ?? a.amount) > 0
  );

  const compareLabel = data.comparePeriodLabel || 'vs periode sebelumnya';

  const accountGroupsForDash = (() => {
    const byGroup = new Map<
      string,
      {
        id: string;
        name: string;
        color: string | null;
        sortOrder: number;
        accounts: typeof data.accountBalances;
        totalBalance: number;
      }
    >();
    for (const acc of data.accountBalances) {
      if (!acc.accountGroupId || !acc.group) continue;
      const existing = byGroup.get(acc.accountGroupId);
      if (existing) {
        existing.accounts.push(acc);
        existing.totalBalance += acc.balance;
      } else {
        byGroup.set(acc.accountGroupId, {
          id: acc.group.id,
          name: acc.group.name,
          color: acc.group.color,
          sortOrder: acc.group.sortOrder,
          accounts: [acc],
          totalBalance: acc.balance,
        });
      }
    }
    return Array.from(byGroup.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );
  })();
  const ungroupedAccountsForDash = data.accountBalances.filter((a) => !a.accountGroupId);

  const pocketGroupsForDash = (() => {
    const byGroup = new Map<
      string,
      {
        id: string;
        name: string;
        color: string | null;
        sortOrder: number;
        pockets: typeof data.omzetAllocations;
        totalBalance: number;
      }
    >();
    for (const alloc of data.omzetAllocations) {
      if (!alloc.allocationGroupId || !alloc.group) continue;
      const existing = byGroup.get(alloc.allocationGroupId);
      const bal = alloc.pocketBalance ?? alloc.amount;
      if (existing) {
        existing.pockets.push(alloc);
        existing.totalBalance += bal;
      } else {
        byGroup.set(alloc.allocationGroupId, {
          id: alloc.group.id,
          name: alloc.group.name,
          color: alloc.group.color,
          sortOrder: alloc.group.sortOrder,
          pockets: [alloc],
          totalBalance: bal,
        });
      }
    }
    return Array.from(byGroup.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );
  })();
  const ungroupedPocketsForDash = data.omzetAllocations.filter((a) => !a.allocationGroupId);

  return (
    <div>
      <ProductTour phase="DASHBOARD" />
      <div className="page-header" data-tour="dash-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Ringkasan keuangan untuk {data.periodLabel || 'periode ini'}</p>
        </div>
        <div className="page-header-actions" style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {period && (
            <div data-tour="dash-period">
              <DashboardPeriodFilter value={period} onChange={handlePeriodChange} />
            </div>
          )}
        </div>
      </div>

      {data.company && (
        <div className="glass-card" style={{ padding: '20px 24px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
            <div
              style={{
                width: '88px',
                height: '88px',
                borderRadius: '16px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border)',
                color: 'var(--emerald)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                overflow: 'hidden',
              }}
            >
              {data.company.accountType === 'INDIVIDUAL' ? (
                data.company.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.company.avatar}
                    alt={data.company.displayName || data.company.name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <User size={36} />
                )
              ) : data.company.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.company.logo}
                  alt={`Logo ${data.company.name}`}
                  style={{ width: '100%', height: '100%', objectFit: 'contain', padding: '6px' }}
                />
              ) : (
                <Building2 size={36} />
              )}
            </div>
            <div style={{ flex: 1, minWidth: '220px' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                {data.company.accountType === 'INDIVIDUAL' ? 'Profil Anda' : 'Informasi Perusahaan'}
              </div>
              <div style={{ fontSize: '1.375rem', fontWeight: 700, lineHeight: 1.3 }}>
                {data.company.displayName || data.company.name}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '16px',
                  marginTop: '12px',
                  color: 'var(--text-secondary)',
                  fontSize: '0.875rem',
                }}
              >
                {data.company.address ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <MapPin size={14} />
                    {data.company.address}
                  </span>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)' }}>
                    <MapPin size={14} />
                    Alamat belum diisi
                  </span>
                )}
                {data.company.phone ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <Phone size={14} />
                    {data.company.phone}
                  </span>
                ) : (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)' }}>
                    <Phone size={14} />
                    Telepon belum diisi
                  </span>
                )}
              </div>
            </div>
            <Link href="/settings?tab=profil" className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto' }}>
              Edit Profil
            </Link>
          </div>
        </div>
      )}

      <div className="stats-grid" style={{ marginBottom: '24px' }} data-tour="dash-stats">
        <div className="glass-card stat-card emerald">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div className="stat-card-label">Total Pemasukan</div>
              <div className="stat-card-value currency" style={{ color: 'var(--emerald)' }}>
                {formatCurrency(data.totalIncome)}
              </div>
            </div>
            <div className="stat-card-icon emerald">
              <TrendingUp size={24} />
            </div>
          </div>
          <div className={`stat-card-change ${incomeChange >= 0 ? 'positive' : 'negative'}`}>
            {incomeChange >= 0 ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}
            {Math.abs(incomeChange).toFixed(1)}% {compareLabel}
          </div>
        </div>

        <div className="glass-card stat-card rose">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div className="stat-card-label">Total Pengeluaran</div>
              <div className="stat-card-value currency" style={{ color: 'var(--rose)' }}>
                {formatCurrency(data.totalExpense)}
              </div>
            </div>
            <div className="stat-card-icon rose">
              <TrendingDown size={24} />
            </div>
          </div>
          <div className={`stat-card-change ${expenseChange <= 0 ? 'positive' : 'negative'}`}>
            {expenseChange <= 0 ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
            {Math.abs(expenseChange).toFixed(1)}% {compareLabel}
          </div>
        </div>

        <div className="glass-card stat-card blue">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div className="stat-card-label">Profit Bersih</div>
              <div className="stat-card-value currency" style={{ color: 'var(--blue)' }}>
                {formatCurrency(data.profit)}
              </div>
            </div>
            <div className="stat-card-icon blue">
              <DollarSign size={24} />
            </div>
          </div>
          <div className={`stat-card-change ${profitChange >= 0 ? 'positive' : 'negative'}`}>
            {profitChange >= 0 ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}
            {Math.abs(profitChange).toFixed(1)}% {compareLabel}
          </div>
        </div>

        <div className="glass-card stat-card purple">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div className="stat-card-label">Margin Profit</div>
              <div className="stat-card-value currency" style={{ color: 'var(--purple)' }}>
                {data.profitMargin.toFixed(1)}%
              </div>
            </div>
            <div className="stat-card-icon purple">
              <Percent size={24} />
            </div>
          </div>
          <div className="stat-card-change">Dari total pemasukan</div>
        </div>
      </div>

      {data.canUseDebts ? (
        <div
          className="glass-card"
          style={{
            padding: '16px 20px',
            marginBottom: '24px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                display: 'grid',
                placeItems: 'center',
                background: 'rgba(244,63,94,0.1)',
                color: 'var(--rose)',
              }}
            >
              <HandCoins size={18} />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Sisa utang</div>
              <div className="currency" style={{ fontWeight: 700, color: 'var(--rose)' }}>
                {formatCurrency(data.outstandingUtang || 0)}
              </div>
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Sisa piutang</div>
            <div className="currency" style={{ fontWeight: 700, color: 'var(--emerald)' }}>
              {formatCurrency(data.outstandingPiutang || 0)}
            </div>
          </div>
          <Link href="/debts" className="btn btn-secondary btn-sm">
            Kelola utang piutang
          </Link>
        </div>
      ) : (
        <div
          className="glass-card"
          style={{
            padding: '16px 20px',
            marginBottom: '24px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                display: 'grid',
                placeItems: 'center',
                background: 'var(--amber-bg)',
                color: 'var(--amber)',
              }}
            >
              <HandCoins size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Utang & Piutang</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Fitur Pro — catat utang supplier & piutang pelanggan
              </div>
            </div>
          </div>
          <Link href="/billing" className="btn btn-primary btn-sm">
            Upgrade Pro
          </Link>
        </div>
      )}

      {/* Saldo Rekening + Alokasi Dana berdampingan */}
      <div className="two-col-grid" style={{ marginBottom: '24px' }}>
        <div className="glass-card chart-card" data-tour="dash-accounts">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 className="chart-card-title" style={{ margin: 0 }}>Saldo Rekening</h3>
            <Link href="/accounts" className="btn btn-secondary btn-sm">
              Kelola Rekening
            </Link>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr',
              gap: '10px',
            }}
          >
            <div
              className="glass-card"
              style={{
                padding: '14px 16px',
                borderLeft: '3px solid var(--blue)',
                background: 'var(--bg-secondary)',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Total Saldo</div>
              <div className="currency" style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--blue)', marginTop: '4px' }}>
                {formatCurrency(data.totalBalance)}
              </div>
            </div>
            {accountGroupsForDash.map((g) => (
              <div
                key={g.id}
                className="glass-card"
                style={{
                  padding: '14px 16px',
                  borderLeft: `3px solid ${g.color || '#3b82f6'}`,
                  background: 'var(--bg-secondary)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Wallet size={14} />
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{g.name}</span>
                  <span style={{ marginLeft: 'auto' }}>{g.accounts.length} rekening</span>
                </div>
                <div
                  className="currency"
                  style={{
                    fontSize: '1.15rem',
                    fontWeight: 700,
                    marginTop: '4px',
                    color: g.totalBalance >= 0 ? 'var(--blue)' : 'var(--rose)',
                  }}
                >
                  {formatCurrency(g.totalBalance)}
                </div>
                <div style={{ display: 'grid', gap: '6px', marginTop: '10px' }}>
                  {g.accounts.map((acc) => (
                    <div
                      key={acc.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                        fontSize: '0.8125rem',
                        padding: '6px 8px',
                        borderRadius: '6px',
                        background: 'var(--bg-primary, var(--bg-tertiary))',
                      }}
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>{acc.name}</span>
                      <span
                        className="currency"
                        style={{
                          fontWeight: 600,
                          color: acc.balance >= 0 ? 'var(--emerald)' : 'var(--rose)',
                        }}
                      >
                        {formatCurrency(acc.balance)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {ungroupedAccountsForDash.map((acc) => (
              <div
                key={acc.id}
                className="glass-card"
                style={{
                  padding: '14px 16px',
                  borderLeft: `3px solid ${acc.color || '#64748b'}`,
                  background: 'var(--bg-secondary)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  <Wallet size={14} />
                  {acc.name}
                  <span style={{ marginLeft: 'auto' }}>{getAccountTypeLabel(acc.type)}</span>
                </div>
                <div
                  className="currency"
                  style={{
                    fontSize: '1.1rem',
                    fontWeight: 700,
                    marginTop: '4px',
                    color: acc.balance >= 0 ? 'var(--emerald)' : 'var(--rose)',
                  }}
                >
                  {formatCurrency(acc.balance)}
                </div>
              </div>
            ))}
            {data.accountBalances.length === 0 && (
              <div className="empty-state" style={{ padding: '24px 0' }}>
                <p>Belum ada rekening.</p>
                <Link href="/accounts" className="btn btn-primary btn-sm" style={{ marginTop: '12px' }}>
                  Tambah Rekening
                </Link>
              </div>
            )}
          </div>
        </div>

        <div className="glass-card chart-card" data-tour="dash-pockets">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 className="chart-card-title" style={{ margin: 0 }}>Kantong Alokasi</h3>
            <Link href="/accounts?tab=kantong" className="btn btn-secondary btn-sm">
              Atur Kantong
            </Link>
          </div>

          {data.omzetAllocations.length > 0 ? (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '16px' }}>
                <div style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '8px' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Total rekening</div>
                  <div className="currency" style={{ fontWeight: 700, color: 'var(--emerald)' }}>
                    {formatCurrency(data.totalBalance)}
                  </div>
                </div>
                <div style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '8px' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Total kantong</div>
                  <div
                    className="currency"
                    style={{
                      fontWeight: 700,
                      color: data.totalsMismatch
                        ? 'var(--amber, #f59e0b)'
                        : data.totalAllocated < 0
                          ? 'var(--rose)'
                          : 'var(--blue)',
                    }}
                  >
                    {formatCurrency(data.totalAllocated)}
                  </div>
                </div>
              </div>

              {data.showAllocationTransferAlert && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '12px',
                    padding: '14px 16px',
                    marginBottom: '16px',
                    background: 'var(--bg-secondary)',
                    borderRadius: '10px',
                    borderLeft: '3px solid var(--amber, #f59e0b)',
                  }}
                >
                  <Lightbulb
                    size={20}
                    style={{ color: 'var(--amber, #f59e0b)', flexShrink: 0, marginTop: '2px' }}
                  />
                  <div style={{ minWidth: 0 }}>
                    {(() => {
                      const balanceOff =
                        !!data.allocationBalanceMismatch ||
                        (!!data.totalsMismatch && Math.abs(data.unallocated) < 1);
                      const tipCount = data.transferRecommendationCount || 0;
                      return (
                        <>
                          <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '4px' }}>
                            {balanceOff
                              ? 'Saldo rekening dan kantong belum seimbang'
                              : 'Ada saran transfer antar rekening'}
                          </div>
                          <p
                            style={{
                              margin: '0 0 10px',
                              fontSize: '0.8125rem',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {balanceOff && data.totalsMismatch && Math.abs(data.unallocated) < 1 ? (
                              <>
                                Total rekening ({formatCurrency(data.totalBalance)}) dan total kantong (
                                {formatCurrency(data.totalAllocated)}) belum sama.{' '}
                              </>
                            ) : null}
                            {tipCount > 0
                              ? balanceOff
                                ? `Ada ${tipCount} saran transfer di halaman Rekening.`
                                : `Total sudah sama (${formatCurrency(data.totalBalance)}), tapi lokasi uang di rekening belum sesuai % alokasi income. Ada ${tipCount} saran transfer.`
                              : 'Periksa rekomendasi transfer di halaman Rekening agar dana mengikuti rencana kantong.'}
                          </p>
                        </>
                      );
                    })()}
                    <Link href="/accounts" className="btn btn-secondary btn-sm">
                      Lihat rekomendasi transfer
                    </Link>
                  </div>
                </div>
              )}

              {data.unallocated !== 0 && (
                <div
                  style={{
                    padding: '12px',
                    background: 'var(--bg-secondary)',
                    borderRadius: '8px',
                    marginBottom: '16px',
                    borderLeft: '3px solid #94a3b8',
                  }}
                >
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    Rekening belum tertaut kantong
                  </div>
                  <div
                    className="currency"
                    style={{
                      fontWeight: 700,
                      marginTop: '4px',
                      color: data.unallocated < 0 ? 'var(--rose)' : 'var(--text-primary)',
                    }}
                  >
                    {formatCurrency(data.unallocated)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    Kaitkan ke kantong di tab Kantong Alokasi agar saldo tampil di sana
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '12px', marginBottom: '12px' }}>
                {pocketGroupsForDash.map((g) => (
                  <div
                    key={g.id}
                    style={{
                      padding: '12px',
                      borderRadius: '10px',
                      background: 'var(--bg-secondary)',
                      borderLeft: `3px solid ${g.color || '#3b82f6'}`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        marginBottom: '8px',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 600 }}>{g.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {g.pockets.length} kantong
                        </div>
                      </div>
                      <span
                        className="currency"
                        style={{
                          fontWeight: 700,
                          color: g.totalBalance < 0 ? 'var(--rose)' : 'var(--blue)',
                        }}
                      >
                        {formatCurrency(g.totalBalance)}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gap: '0' }}>
                      {g.pockets.map((alloc, i) => {
                        const balance = alloc.pocketBalance ?? alloc.amount;
                        return (
                          <div
                            key={alloc.id || i}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'flex-start',
                              gap: '12px',
                              padding: '8px 0',
                              borderTop: '1px solid var(--border)',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', minWidth: 0 }}>
                              <div
                                style={{
                                  width: '8px',
                                  height: '8px',
                                  borderRadius: '50%',
                                  background: alloc.color,
                                  marginTop: '5px',
                                  flexShrink: 0,
                                }}
                              />
                              <div style={{ minWidth: 0 }}>
                                <div>
                                  <span style={{ fontSize: '0.875rem' }}>{alloc.name}</span>
                                  <span
                                    style={{
                                      fontSize: '0.75rem',
                                      color: 'var(--text-secondary)',
                                      marginLeft: '6px',
                                    }}
                                  >
                                    ({alloc.percentage || 0}%)
                                  </span>
                                </div>
                                {alloc.accountName && (
                                  <div
                                    style={{
                                      fontSize: '0.75rem',
                                      color: 'var(--text-muted)',
                                      marginTop: '2px',
                                    }}
                                  >
                                    {alloc.accountName}
                                  </div>
                                )}
                              </div>
                            </div>
                            <span
                              className="currency"
                              style={{
                                fontWeight: 600,
                                flexShrink: 0,
                                fontSize: '0.875rem',
                                color: balance < 0 ? 'var(--rose)' : 'var(--blue)',
                              }}
                            >
                              {formatCurrency(balance)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {ungroupedPocketsForDash.map((alloc, i) => {
                  const balance = alloc.pocketBalance ?? alloc.amount;
                  const target = alloc.incomeTarget ?? 0;
                  const selisih = alloc.incomeSelisih ?? 0;
                  const hasSelisih = (data.totalIncome || 0) > 0 && Math.abs(selisih) >= 1;
                  return (
                    <div
                      key={alloc.id || i}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '12px',
                        padding: '10px 0',
                        borderBottom: '1px solid var(--border)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', minWidth: 0 }}>
                        <div
                          style={{
                            width: '10px',
                            height: '10px',
                            borderRadius: '50%',
                            background: alloc.color,
                            marginTop: '5px',
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div>
                            <span>{alloc.name}</span>
                            <span
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--text-secondary)',
                                marginLeft: '6px',
                              }}
                            >
                              ({alloc.percentage || 0}%)
                            </span>
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            Income masuk {formatCurrency(alloc.monthIn || 0)} · Keluar{' '}
                            {formatCurrency(alloc.monthOut || 0)}
                          </div>
                          {alloc.accountName ? (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                              {alloc.accountName}:{' '}
                              <span className="currency">{formatCurrency(alloc.accountBalance ?? 0)}</span>
                            </div>
                          ) : (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                              Belum dikaitkan ke rekening
                            </div>
                          )}
                          {hasSelisih && (
                            <div
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--amber, #d97706)',
                                fontWeight: 600,
                                marginTop: '2px',
                              }}
                            >
                              Selisih vs alokasi income {alloc.percentage || 0}%:{' '}
                              <span className="currency">
                                {selisih > 0 ? '+' : ''}
                                {formatCurrency(selisih)}
                              </span>
                              <span
                                style={{ fontWeight: 400, marginLeft: '4px', color: 'var(--text-muted)' }}
                              >
                                (target income {formatCurrency(target)})
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        className="currency"
                        style={{
                          fontWeight: 600,
                          flexShrink: 0,
                          color: balance < 0 ? 'var(--rose)' : 'var(--blue)',
                        }}
                      >
                        {formatCurrency(balance)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {allocationPieData.length > 0 && (
                <div style={{ height: '180px' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={allocationPieData.map((a) => ({
                          ...a,
                          amount: a.pocketBalance ?? a.amount,
                        }))}
                        cx="50%"
                        cy="50%"
                        innerRadius={40}
                        outerRadius={70}
                        paddingAngle={2}
                        dataKey="amount"
                        nameKey="name"
                        stroke="none"
                      >
                        {allocationPieData.map((entry, index) => (
                          <Cell key={`alloc-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        formatter={(value) => formatCurrency(Number(value ?? 0))}
                        contentStyle={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border)' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state" style={{ padding: '40px 0' }}>
              <p>Belum ada kantong alokasi.</p>
              <Link href="/accounts?tab=kantong" className="btn btn-primary btn-sm" style={{ marginTop: '12px' }}>
                Atur Kantong
              </Link>
            </div>
          )}
        </div>
      </div>

      <div className="charts-grid">
        <div className="glass-card chart-card">
          <h3 className="chart-card-title">{data.trendTitle || 'Tren Keuangan'}</h3>
          <div style={{ width: '100%', height: 320 }}>
            <ResponsiveContainer>
              <LineChart data={data.monthlyTrend} margin={{ top: 10, right: 10, left: 20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="month" stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--text-secondary)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(val) => `Rp${val / 1000000}Jt`} />
                <RechartsTooltip content={<CustomTooltip />} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="income" name="Pemasukan" stroke="var(--emerald)" strokeWidth={3} dot={{ r: 4, fill: 'var(--bg-primary)', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="expense" name="Pengeluaran" stroke="var(--rose)" strokeWidth={3} dot={{ r: 4, fill: 'var(--bg-primary)', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="profit" name="Profit" stroke="var(--blue)" strokeWidth={3} dot={{ r: 4, fill: 'var(--bg-primary)', strokeWidth: 2 }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card chart-card">
          <h3 className="chart-card-title">Distribusi Pengeluaran</h3>
          <div style={{ width: '100%', height: 320, display: 'flex', flexDirection: 'column' }}>
            {data.expenseByCategory.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.expenseByCategory} cx="50%" cy="45%" innerRadius={60} outerRadius={100} paddingAngle={2} dataKey="value" stroke="none">
                    {data.expenseByCategory.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip formatter={(value) => formatCurrency(Number(value ?? 0))} contentStyle={{ background: 'var(--bg-tertiary)', border: '1px solid var(--border)', borderRadius: '8px' }} itemStyle={{ color: 'var(--text-primary)' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="empty-state" style={{ padding: '40px 0', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <p>Belum ada data pengeluaran pada periode ini</p>
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center', marginTop: 'auto' }}>
              {data.expenseByCategory.map((cat, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem' }}>
                  <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: cat.color }}></div>
                  <span style={{ color: 'var(--text-secondary)' }}>{cat.name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="glass-card chart-card" style={{ marginTop: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h3 className="chart-card-title" style={{ margin: 0 }}>
            Transaksi Terakhir
          </h3>
        </div>

        <div className="table-container">
          {data.recentTransactions.length > 0 ? (
            <table className="data-table">
              <tbody>
                {data.recentTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td style={{ width: '100px', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                      {formatDate(tx.date).substring(0, 6)}
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{tx.description}</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px', flexWrap: 'wrap' }}>
                        <span className="badge" style={{ background: `${tx.categoryColor}20`, color: tx.categoryColor, fontSize: '0.6875rem' }}>
                          {tx.categoryName}
                        </span>
                        {tx.accountName && (
                          <span className="badge" style={{ background: 'var(--bg-secondary)', color: 'var(--text-secondary)', fontSize: '0.6875rem' }}>
                            {tx.accountName}
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600, color: tx.type === 'INCOME' ? 'var(--emerald)' : 'var(--rose)' }} className="currency">
                      {tx.type === 'INCOME' ? '+' : '-'}
                      {formatCurrency(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty-state" style={{ padding: '60px 0' }}>
              <p>Belum ada transaksi.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
