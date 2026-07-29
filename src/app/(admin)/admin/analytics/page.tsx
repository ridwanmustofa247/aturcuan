'use client';

import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Building2, RefreshCw, TrendingUp, Users } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type Analytics = {
  period: number;
  trend: Array<{ date: string; users: number; companies: number }>;
  planDistribution: Record<string, number>;
  trials: {
    active: number;
    ended: number;
    used: number;
    converted: number;
    conversionPercent: number;
  };
  subscriptionSnapshot: { canceled: number; expired: number };
  revenue: null;
  revenueNotice: string;
};

export default function AdminAnalyticsPage() {
  const [period, setPeriod] = useState(90);
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/analytics?period=${period}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat analitik');
      setData(json);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat analitik');
    } finally {
      setLoading(false);
    }
  }, [period]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  return (
    <div className="admin-page">
      <div className="page-header admin-page-header">
        <div><div className="admin-title-row"><BarChart3 size={22} /><h1 className="page-title">Analitik Admin</h1></div><p>Analisis pertumbuhan user, perusahaan, paket, trial, dan kondisi langganan.</p></div>
        <div className="admin-toolbar"><select className="form-input" value={period} onChange={(e) => setPeriod(Number(e.target.value))}><option value={30}>30 hari</option><option value={90}>90 hari</option><option value={365}>1 tahun</option></select><button className="btn btn-secondary" disabled={loading} onClick={load}><RefreshCw size={16} /> Segarkan</button></div>
      </div>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      {loading && !data ? <div className="glass-card-static admin-empty">Memuat analitik...</div> : data ? (
        <>
          <section className="admin-kpi-grid">
            <article className="glass-card-static admin-kpi-card"><div className="admin-kpi-icon"><Users size={20} /></div><div><span>User baru</span><strong>{data.trend.reduce((sum, row) => sum + row.users, 0)}</strong><small>{period} hari terakhir</small></div></article>
            <article className="glass-card-static admin-kpi-card"><div className="admin-kpi-icon"><Building2 size={20} /></div><div><span>Perusahaan baru</span><strong>{data.trend.reduce((sum, row) => sum + row.companies, 0)}</strong><small>{period} hari terakhir</small></div></article>
            <article className="glass-card-static admin-kpi-card"><div className="admin-kpi-icon"><TrendingUp size={20} /></div><div><span>Konversi trial</span><strong>{data.trials.conversionPercent}%</strong><small>{data.trials.converted} dari {data.trials.used} trial</small></div></article>
            <article className="glass-card-static admin-kpi-card"><div className="admin-kpi-icon"><BarChart3 size={20} /></div><div><span>Batal / expired</span><strong>{data.subscriptionSnapshot.canceled + data.subscriptionSnapshot.expired}</strong><small>{data.subscriptionSnapshot.canceled} batal · {data.subscriptionSnapshot.expired} expired</small></div></article>
          </section>
          <article className="glass-card-static admin-chart-card">
            <div className="admin-section-heading"><div><TrendingUp size={18} /><h2>Pertumbuhan harian</h2></div></div>
            <div className="admin-chart-wrap">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.trend}>
                  <defs><linearGradient id="adminUsers" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10b981" stopOpacity={0.35}/><stop offset="95%" stopColor="#10b981" stopOpacity={0}/></linearGradient><linearGradient id="adminCompanies" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3}/><stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/></linearGradient></defs>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tickFormatter={(value) => value.slice(5)} minTickGap={28} />
                  <YAxis allowDecimals={false} width={32} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="users" name="User" stroke="#10b981" fill="url(#adminUsers)" />
                  <Area type="monotone" dataKey="companies" name="Perusahaan" stroke="#3b82f6" fill="url(#adminCompanies)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </article>
          <section className="admin-detail-grid">
            <article className="glass-card-static admin-section-card"><div className="admin-section-heading"><div><BarChart3 size={18} /><h2>Distribusi paket</h2></div></div><div className="admin-plan-bars">{Object.entries(data.planDistribution).map(([plan, count]) => { const total = Math.max(1, Object.values(data.planDistribution).reduce((sum, value) => sum + value, 0)); return <div key={plan}><div><span>{plan === 'BASIC' ? 'Starter' : plan}</span><strong>{count}</strong></div><span><i style={{ width: `${Math.max(3, (count / total) * 100)}%` }} /></span></div>; })}</div></article>
            <article className="glass-card-static admin-section-card"><div className="admin-section-heading"><div><TrendingUp size={18} /><h2>Perjalanan trial</h2></div></div><dl className="admin-detail-list"><div><dt>Trial aktif</dt><dd>{data.trials.active}</dd></div><div><dt>Trial telah berakhir</dt><dd>{data.trials.ended}</dd></div><div><dt>Trial pernah dipakai</dt><dd>{data.trials.used}</dd></div><div><dt>Konversi berbayar</dt><dd>{data.trials.converted}</dd></div></dl></article>
          </section>
          <div className="glass-card-static admin-store-notice"><BarChart3 size={18} /><span>{data.revenueNotice}</span></div>
        </>
      ) : null}
    </div>
  );
}
