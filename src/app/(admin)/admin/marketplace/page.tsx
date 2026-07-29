'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock3,
  RefreshCw,
  Search,
  Store,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { useAdminAccess } from '@/components/AdminAccessProvider';

type SyncLog = {
  id: string;
  resource: string;
  status: string;
  fetched: number;
  created: number;
  updated: number;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string | null;
};
type Connection = {
  id: string;
  platform: string;
  shopName: string;
  status: string;
  company: { id: string; name: string };
  tokenExpiresAt: string | null;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  isSyncing: boolean;
  health: { hasError: boolean; tokenEndingSoon: boolean; neverSynced: boolean; stale: boolean };
  syncLogs: SyncLog[];
};
type MarketplaceResponse = {
  items: Connection[];
  pagination: { page: number; total: number; totalPages: number };
  filters: {
    companies: Array<{ id: string; name: string }>;
    platforms: string[];
    statuses: string[];
    resources: string[];
  };
};

export default function AdminMarketplacePage() {
  const { hasPermission } = useAdminAccess();
  const canRetry = hasPermission('marketplace.retry');
  const [data, setData] = useState<MarketplaceResponse | null>(null);
  const [company, setCompany] = useState('');
  const [platform, setPlatform] = useState('');
  const [status, setStatus] = useState('');
  const [resource, setResource] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: '25',
      ...(company ? { company } : {}),
      ...(platform ? { platform } : {}),
      ...(status ? { status } : {}),
      ...(resource ? { resource } : {}),
    });
    try {
      const res = await fetch(`/api/admin/marketplace?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat marketplace');
      setData(json);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat marketplace');
    } finally {
      setLoading(false);
    }
  }, [company, page, platform, resource, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const setFilter = (setter: (value: string) => void, value: string) => {
    setPage(1);
    setter(value);
  };

  const retry = async (connection: Connection, failedResource: string) => {
    if (!window.confirm(`Ulangi sinkronisasi ${failedResource} untuk ${connection.shopName} selama 7 hari terakhir?`)) return;
    const key = `${connection.id}:${failedResource}`;
    setRetrying(key);
    setError('');
    try {
      const res = await fetch(`/api/admin/marketplace/${connection.id}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resource: failedResource, confirmed: true }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Retry gagal');
      setFeedback(`Sinkronisasi ${failedResource} berhasil dijalankan.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry gagal');
    } finally {
      setRetrying('');
    }
  };

  return (
    <div className="admin-page">
      <div className="page-header admin-page-header">
        <div><div className="admin-title-row"><Store size={22} /><h1 className="page-title">Marketplace Admin</h1></div><p>Pantau kesehatan koneksi toko, token, sinkronisasi, dan kegagalan resource.</p></div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}><RefreshCw size={16} /> Segarkan</button>
      </div>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      {feedback ? <div className="alert alert-success">{feedback}</div> : null}
      <div className="glass-card-static admin-filter-bar">
        <label className="admin-search-field"><Search size={17} /><input className="form-input" list="admin-company-options" placeholder="Cari perusahaan..." value={company} onChange={(e) => setFilter(setCompany, e.target.value)} /></label>
        <datalist id="admin-company-options">{data?.filters.companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</datalist>
        <select className="form-input" value={platform} onChange={(e) => setFilter(setPlatform, e.target.value)}><option value="">Semua platform</option><option value="SHOPEE">Shopee</option><option value="TIKTOK_SHOP">TikTok Shop</option></select>
        <select className="form-input" value={status} onChange={(e) => setFilter(setStatus, e.target.value)}><option value="">Semua status</option>{data?.filters.statuses.map((item) => <option key={item}>{item}</option>)}</select>
        <select className="form-input" value={resource} onChange={(e) => setFilter(setResource, e.target.value)}><option value="">Semua resource</option>{data?.filters.resources.map((item) => <option key={item}>{item}</option>)}</select>
      </div>

      {loading && !data ? <div className="glass-card-static admin-empty">Memuat koneksi marketplace...</div> : !data?.items.length ? <div className="glass-card-static admin-empty">Tidak ada koneksi yang sesuai filter.</div> : (
        <div className="admin-marketplace-grid">
          {data.items.map((connection) => {
            const failedLogs = connection.syncLogs.filter((log) => log.status === 'FAILED');
            return (
              <article className="glass-card-static admin-marketplace-card" key={connection.id}>
                <div className="admin-section-heading"><div><Store size={18} /><h2>{connection.shopName}</h2></div><span className={`badge ${connection.health.hasError ? 'badge-rose' : 'badge-emerald'}`}>{connection.isSyncing ? 'SYNCING' : connection.status}</span></div>
                <p><strong>{connection.company.name}</strong><small>{connection.platform}</small></p>
                <div className="admin-health-flags">
                  {connection.health.hasError ? <span className="is-danger"><AlertTriangle size={14} /> Error</span> : null}
                  {connection.health.tokenEndingSoon ? <span className="is-warning"><Clock3 size={14} /> Token &lt; 7 hari</span> : null}
                  {connection.health.neverSynced ? <span className="is-warning"><Clock3 size={14} /> Belum sinkron</span> : null}
                  {connection.health.stale ? <span className="is-warning"><Clock3 size={14} /> Lebih dari 24 jam</span> : null}
                  {!connection.health.hasError && !connection.health.tokenEndingSoon && !connection.health.neverSynced && !connection.health.stale ? <span className="is-good">Sehat</span> : null}
                </div>
                <dl className="admin-detail-list">
                  <div><dt>Sinkron terakhir</dt><dd>{formatDate(connection.lastSyncAt) || 'Belum pernah'}</dd></div>
                  <div><dt>Token berakhir</dt><dd>{formatDate(connection.tokenExpiresAt) || 'Tidak diketahui'}</dd></div>
                </dl>
                {connection.lastSyncError ? <div className="admin-sync-error">{connection.lastSyncError}</div> : null}
                <details className="admin-history" open={failedLogs.length > 0}>
                  <summary>Riwayat sinkronisasi ({connection.syncLogs.length})</summary>
                  <div className="admin-sync-log-list">
                    {connection.syncLogs.map((log) => (
                      <div key={log.id}>
                        <span><strong>{log.resource} · {log.status}</strong><small>{formatDate(log.startedAt)} · {log.fetched} data</small>{log.errorMessage ? <small className="admin-error-text">{log.errorMessage}</small> : null}</span>
                        {log.status === 'FAILED' && canRetry ? <button className="btn btn-secondary btn-sm" disabled={connection.isSyncing || retrying === `${connection.id}:${log.resource}`} onClick={() => retry(connection, log.resource)}><RefreshCw size={14} /> {retrying === `${connection.id}:${log.resource}` ? 'Proses...' : 'Ulangi'}</button> : null}
                      </div>
                    ))}
                  </div>
                </details>
              </article>
            );
          })}
        </div>
      )}
      {data ? <div className="glass-card-static admin-pagination"><span>{data.pagination.total} koneksi · halaman {data.pagination.page} dari {data.pagination.totalPages}</span><div><button className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={16} /></button><button className="btn btn-secondary btn-sm" disabled={page >= data.pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)}><ChevronRight size={16} /></button></div></div> : null}
    </div>
  );
}
