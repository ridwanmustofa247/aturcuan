'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Building2,
  CreditCard,
  ExternalLink,
  Landmark,
  ReceiptText,
  Store,
  Users,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';

type Detail = {
  id: string;
  name: string;
  accountType: string;
  createdAt: string;
  owner: { id: string; name: string; email: string } | null;
  lastActivityAt: string;
  _count: { members: number; accounts: number; transactions: number; marketplaceConnections: number };
  subscription: {
    planLabel: string;
    effectivePlanLabel: string;
    status: string;
    currentPeriodEnd: string | null;
    trialEndsAt: string | null;
    provider: string | null;
  };
  members: Array<{ id: string; role: string; user: { id: string; name: string; email: string } }>;
  accounts: Array<{ id: string; name: string; type: string }>;
  transactions: Array<{ id: string; date: string; description: string; type: string; amount: number }>;
  marketplaceConnections: Array<{
    id: string;
    platform: string;
    shopName: string;
    status: string;
    lastOrderSyncAt: string | null;
    lastSyncError: string | null;
  }>;
  links: { dashboard: string; transactions: string };
};

export default function AdminCompanyDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/companies/${params.id}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat detail');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat detail');
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (loading) return <div className="glass-card-static admin-empty">Memuat detail perusahaan...</div>;
  if (!data) return <div className="alert alert-danger">{error || 'Perusahaan tidak ditemukan'}</div>;

  return (
    <div className="admin-page">
      <div className="page-header admin-page-header">
        <div>
          <Link href="/admin/companies" className="admin-back-link"><ArrowLeft size={16} /> Kembali ke perusahaan</Link>
          <div className="admin-title-row"><Building2 size={22} /><h1 className="page-title">{data.name}</h1></div>
          <p>{data.accountType === 'INDIVIDUAL' ? 'Workspace individu' : 'Workspace bisnis'} · dibuat {formatDate(data.createdAt)} · aktivitas terakhir {formatDate(data.lastActivityAt)}</p>
        </div>
        <div className="admin-toolbar">
          <Link href={data.links.dashboard} className="btn btn-secondary"><ExternalLink size={16} /> Dashboard</Link>
          <Link href={data.links.transactions} className="btn btn-secondary"><ExternalLink size={16} /> Transaksi</Link>
        </div>
      </div>

      <section className="admin-kpi-grid">
        {[
          [Users, 'Anggota', data._count.members],
          [Landmark, 'Rekening', data._count.accounts],
          [ReceiptText, 'Transaksi', data._count.transactions],
          [Store, 'Toko terhubung', data._count.marketplaceConnections],
        ].map(([Icon, label, value]) => {
          const ItemIcon = Icon as typeof Users;
          return <article key={String(label)} className="glass-card-static admin-kpi-card"><div className="admin-kpi-icon"><ItemIcon size={20} /></div><div><span>{String(label)}</span><strong>{String(value)}</strong></div></article>;
        })}
      </section>

      <section className="admin-detail-grid">
        <article className="glass-card-static admin-section-card">
          <div className="admin-section-heading"><div><CreditCard size={18} /><h2>Langganan</h2></div><Link href="/admin/subscriptions">Kelola</Link></div>
          <dl className="admin-detail-list">
            <div><dt>Paket aktif</dt><dd>{data.subscription.effectivePlanLabel}</dd></div>
            <div><dt>Status</dt><dd>{data.subscription.status}</dd></div>
            <div><dt>Provider</dt><dd>{data.subscription.provider || 'Manual'}</dd></div>
            <div><dt>Periode / trial</dt><dd>{formatDate(data.subscription.trialEndsAt || data.subscription.currentPeriodEnd) || '—'}</dd></div>
          </dl>
        </article>
        <article className="glass-card-static admin-section-card">
          <div className="admin-section-heading"><div><Users size={18} /><h2>Owner & anggota</h2></div></div>
          <div className="admin-list-stack">
            {data.members.map((member) => <div key={member.id}><span><strong>{member.user.name}</strong><small>{member.user.email}</small></span><span className="badge">{member.role}</span></div>)}
          </div>
        </article>
      </section>

      <section className="admin-detail-grid">
        <article className="glass-card-static admin-section-card">
          <div className="admin-section-heading"><div><Store size={18} /><h2>Marketplace</h2></div></div>
          {data.marketplaceConnections.length ? <div className="admin-list-stack">{data.marketplaceConnections.map((connection) => <div key={connection.id}><span><strong>{connection.shopName}</strong><small>{connection.platform} · sinkron {formatDate(connection.lastOrderSyncAt) || 'belum pernah'}</small>{connection.lastSyncError ? <small className="admin-error-text">{connection.lastSyncError}</small> : null}</span><span className="badge">{connection.status}</span></div>)}</div> : <p className="admin-note">Belum ada toko marketplace terhubung.</p>}
        </article>
        <article className="glass-card-static admin-section-card">
          <div className="admin-section-heading"><div><ReceiptText size={18} /><h2>Transaksi terbaru</h2></div></div>
          {data.transactions.length ? <div className="admin-list-stack">{data.transactions.slice(0, 6).map((transaction) => <div key={transaction.id}><span><strong>{transaction.description}</strong><small>{formatDate(transaction.date)} · {transaction.type}</small></span><span>Rp {new Intl.NumberFormat('id-ID').format(transaction.amount)}</span></div>)}</div> : <p className="admin-note">Belum ada transaksi.</p>}
        </article>
      </section>
    </div>
  );
}
