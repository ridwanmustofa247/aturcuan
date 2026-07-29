'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  Clock3,
  RefreshCw,
  ShieldCheck,
  Store,
  TrendingUp,
  Users,
} from 'lucide-react';

type Overview = {
  period: number;
  generatedAt: string;
  kpi: {
    users: { total: number; new: number; growthPercent: number; active: number };
    companies: { total: number; new: number; growthPercent: number; active: number };
    trials: { active: number; endingSoon: number; used: number; conversionPercent: number };
    subscriptions: { problematic: number; canceledOrExpired: number };
  };
  planDistribution: Record<'FREE' | 'BASIC' | 'PRO' | 'BUSINESS', number>;
  trend: Array<{ date: string; users: number; companies: number }>;
  attention: {
    trialEndingSoon: number;
    subscriptionProblems: number;
    marketplaceProblems: number;
  };
};

function KpiCard({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: typeof Users;
  label: string;
  value: string | number;
  detail: string;
}) {
  return (
    <article className="glass-card-static admin-kpi-card">
      <div className="admin-kpi-icon"><Icon size={20} /></div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </article>
  );
}

export default function AdminOverviewPage() {
  const [period, setPeriod] = useState(30);
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/overview?period=${period}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat ringkasan');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan');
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
        <div>
          <h1 className="page-title">Ringkasan Admin</h1>
          <p>Pantau pertumbuhan, aktivitas, paket, dan masalah operasional AturCuan.</p>
        </div>
        <div className="admin-toolbar">
          <select
            className="form-input"
            value={period}
            onChange={(event) => setPeriod(Number(event.target.value))}
            aria-label="Periode ringkasan"
          >
            <option value={7}>7 hari</option>
            <option value={30}>30 hari</option>
            <option value={90}>90 hari</option>
          </select>
          <button className="btn btn-secondary" type="button" onClick={load} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} /> Segarkan
          </button>
        </div>
      </div>

      {error ? <div className="alert alert-danger">{error}</div> : null}
      {loading && !data ? (
        <div className="glass-card-static admin-empty">Memuat ringkasan admin...</div>
      ) : data ? (
        <>
          <section className="admin-kpi-grid">
            <KpiCard
              icon={Users}
              label="Total user"
              value={data.kpi.users.total}
              detail={`${data.kpi.users.new} baru · ${data.kpi.users.growthPercent}% pertumbuhan`}
            />
            <KpiCard
              icon={ShieldCheck}
              label="User aktif"
              value={data.kpi.users.active}
              detail={`Aktif dalam ${period} hari dari aktivitas perangkat`}
            />
            <KpiCard
              icon={Building2}
              label="Workspace"
              value={data.kpi.companies.total}
              detail={`${data.kpi.companies.active} aktif · ${data.kpi.companies.growthPercent}% pertumbuhan`}
            />
            <KpiCard
              icon={Clock3}
              label="Trial aktif"
              value={data.kpi.trials.active}
              detail={`${data.kpi.trials.endingSoon} berakhir dalam 7 hari`}
            />
          </section>

          <section className="admin-overview-grid">
            <article className="glass-card-static admin-section-card">
              <div className="admin-section-heading">
                <div><TrendingUp size={18} /><h2>Distribusi paket</h2></div>
                <Link href="/admin/analytics">Buka analitik</Link>
              </div>
              <div className="admin-plan-bars">
                {Object.entries(data.planDistribution).map(([plan, count]) => {
                  const total = Math.max(1, data.kpi.companies.total);
                  return (
                    <div key={plan}>
                      <div><span>{plan === 'BASIC' ? 'Starter' : plan}</span><strong>{count}</strong></div>
                      <span><i style={{ width: `${Math.max(3, (count / total) * 100)}%` }} /></span>
                    </div>
                  );
                })}
              </div>
              <p className="admin-note">
                Konversi trial ke paket berbayar: <strong>{data.kpi.trials.conversionPercent}%</strong>
              </p>
            </article>

            <article className="glass-card-static admin-section-card">
              <div className="admin-section-heading">
                <div><AlertTriangle size={18} /><h2>Perlu perhatian</h2></div>
              </div>
              <div className="admin-attention-list">
                <Link href="/admin/subscriptions">
                  <Clock3 size={18} />
                  <span><strong>{data.attention.trialEndingSoon}</strong> trial segera berakhir</span>
                </Link>
                <Link href="/admin/subscriptions">
                  <AlertTriangle size={18} />
                  <span><strong>{data.attention.subscriptionProblems}</strong> langganan bermasalah</span>
                </Link>
                <Link href="/admin/marketplace">
                  <Store size={18} />
                  <span><strong>{data.attention.marketplaceProblems}</strong> koneksi marketplace perlu dicek</span>
                </Link>
              </div>
            </article>
          </section>
        </>
      ) : null}
    </div>
  );
}
