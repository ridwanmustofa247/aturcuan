'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList, Search } from 'lucide-react';
import { formatDate } from '@/lib/utils';

type AuditRow = {
  id: string;
  actorEmailSnapshot: string;
  action: string;
  targetType: string;
  targetId: string | null;
  summary: string;
  changes: unknown;
  createdAt: string;
};
type AuditResponse = {
  items: AuditRow[];
  pagination: { page: number; total: number; totalPages: number };
  filters: { actions: string[] };
};

export default function AdminAuditLogsPage() {
  const [data, setData] = useState<AuditResponse | null>(null);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: '25',
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(action ? { action } : {}),
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
    });
    try {
      const res = await fetch(`/api/admin/audit-logs?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat Audit Log');
      setData(json);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Audit Log');
    } finally {
      setLoading(false);
    }
  }, [action, dateFrom, dateTo, page, search]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const filter = (setter: (value: string) => void, value: string) => {
    setPage(1);
    setter(value);
  };

  return (
    <div className="admin-page">
      <div className="page-header admin-page-header">
        <div>
          <div className="admin-title-row"><ClipboardList size={22} /><h1 className="page-title">Audit Log</h1></div>
          <p>Riwayat tindakan sensitif admin disimpan selama satu tahun tanpa password, token, atau credential.</p>
        </div>
      </div>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      <div className="glass-card-static admin-filter-bar">
        <label className="admin-search-field"><Search size={17} /><input className="form-input" placeholder="Cari actor, tindakan, atau target..." value={search} onChange={(e) => filter(setSearch, e.target.value)} /></label>
        <select className="form-input" value={action} onChange={(e) => filter(setAction, e.target.value)}><option value="">Semua tindakan</option>{data?.filters.actions.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select>
        <input className="form-input" type="date" value={dateFrom} onChange={(e) => filter(setDateFrom, e.target.value)} aria-label="Dari tanggal" />
        <input className="form-input" type="date" value={dateTo} onChange={(e) => filter(setDateTo, e.target.value)} aria-label="Sampai tanggal" />
      </div>
      <div className="glass-card-static admin-table-card">
        {loading && !data ? <div className="admin-empty">Memuat Audit Log...</div> : !data?.items.length ? <div className="admin-empty">Belum ada Audit Log yang sesuai.</div> : (
          <div className="admin-table-scroll">
            <table className="data-table">
              <thead><tr><th>Waktu</th><th>Actor</th><th>Tindakan</th><th>Target</th><th>Ringkasan</th></tr></thead>
              <tbody>{data.items.map((row) => (
                <tr key={row.id}>
                  <td>{formatDate(row.createdAt)}</td>
                  <td>{row.actorEmailSnapshot}</td>
                  <td><span className="badge badge-blue">{row.action.replaceAll('_', ' ')}</span></td>
                  <td><strong>{row.targetType}</strong><small className="admin-cell-sub">{row.targetId || '—'}</small></td>
                  <td><span>{row.summary}</span>{row.changes ? <details className="admin-inline-details"><summary>Lihat perubahan</summary><pre>{JSON.stringify(row.changes, null, 2)}</pre></details> : null}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {data ? <div className="admin-pagination"><span>{data.pagination.total} catatan · halaman {data.pagination.page} dari {data.pagination.totalPages}</span><div><button className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={16} /></button><button className="btn btn-secondary btn-sm" disabled={page >= data.pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)}><ChevronRight size={16} /></button></div></div> : null}
      </div>
    </div>
  );
}
