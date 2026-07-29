'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Building2, ChevronLeft, ChevronRight, Eye, Search } from 'lucide-react';
import { formatDate } from '@/lib/utils';

type CompanyRow = {
  id: string;
  name: string;
  accountType: string;
  createdAt: string;
  lastActivityAt: string;
  owner: { id: string; name: string; email: string } | null;
  memberCount: number;
  transactionCount: number;
  accountCount: number;
  marketplaceConnectionCount: number;
  subscription: {
    plan: string;
    planLabel: string;
    status: string;
    effectivePlan: string;
    effectivePlanLabel: string;
  };
};

type ResponseData = {
  items: CompanyRow[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
  filters: { plans: string[]; statuses: string[]; accountTypes: string[] };
};

export default function AdminCompaniesPage() {
  const [data, setData] = useState<ResponseData | null>(null);
  const [search, setSearch] = useState('');
  const [plan, setPlan] = useState('');
  const [status, setStatus] = useState('');
  const [accountType, setAccountType] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({
      page: String(page),
      pageSize: '25',
      ...(search.trim() ? { search: search.trim() } : {}),
      ...(plan ? { plan } : {}),
      ...(status ? { status } : {}),
      ...(accountType ? { accountType } : {}),
    });
    try {
      const res = await fetch(`/api/admin/companies?${params}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat perusahaan');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat perusahaan');
    } finally {
      setLoading(false);
    }
  }, [accountType, page, plan, search, status]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  const updateFilter = (setter: (value: string) => void, value: string) => {
    setPage(1);
    setter(value);
  };

  return (
    <div className="admin-page">
      <div className="page-header admin-page-header">
        <div>
          <div className="admin-title-row"><Building2 size={22} /><h1 className="page-title">Kelola Perusahaan</h1></div>
          <p>Cari workspace, periksa owner, aktivitas, paket, dan integrasi marketplace.</p>
        </div>
      </div>
      {error ? <div className="alert alert-danger">{error}</div> : null}

      <div className="glass-card-static admin-filter-bar">
        <label className="admin-search-field">
          <Search size={17} />
          <input
            className="form-input"
            placeholder="Cari perusahaan atau owner..."
            value={search}
            onChange={(event) => updateFilter(setSearch, event.target.value)}
          />
        </label>
        <select className="form-input" value={plan} onChange={(e) => updateFilter(setPlan, e.target.value)}>
          <option value="">Semua paket</option>
          <option value="FREE">Free</option>
          <option value="BASIC">Starter</option>
          <option value="PRO">Pro</option>
          <option value="BUSINESS">Business</option>
        </select>
        <select className="form-input" value={status} onChange={(e) => updateFilter(setStatus, e.target.value)}>
          <option value="">Semua status</option>
          <option value="ACTIVE">Aktif</option>
          <option value="TRIALING">Trial</option>
          <option value="PAST_DUE">Bermasalah</option>
          <option value="CANCELED">Batal</option>
          <option value="EXPIRED">Kedaluwarsa</option>
        </select>
        <select
          className="form-input"
          value={accountType}
          onChange={(e) => updateFilter(setAccountType, e.target.value)}
        >
          <option value="">Semua tipe akun</option>
          <option value="BUSINESS">Bisnis</option>
          <option value="INDIVIDUAL">Individu</option>
        </select>
      </div>

      <div className="glass-card-static admin-table-card">
        {loading && !data ? (
          <div className="admin-empty">Memuat perusahaan...</div>
        ) : !data?.items.length ? (
          <div className="admin-empty">Tidak ada perusahaan yang sesuai filter.</div>
        ) : (
          <div className="admin-table-scroll">
            <table className="data-table">
              <thead><tr><th>Perusahaan</th><th>Owner</th><th>Paket</th><th>Aktivitas</th><th>Data</th><th>Aksi</th></tr></thead>
              <tbody>
                {data.items.map((company) => (
                  <tr key={company.id}>
                    <td>
                      <strong>{company.name}</strong>
                      <small className="admin-cell-sub">{company.accountType === 'INDIVIDUAL' ? 'Individu' : 'Bisnis'} · sejak {formatDate(company.createdAt)}</small>
                    </td>
                    <td>{company.owner ? <><span>{company.owner.name}</span><small className="admin-cell-sub">{company.owner.email}</small></> : '—'}</td>
                    <td><span className="badge badge-blue">{company.subscription.effectivePlanLabel}</span><small className="admin-cell-sub">{company.subscription.status}</small></td>
                    <td>{formatDate(company.lastActivityAt)}</td>
                    <td><span>{company.transactionCount} transaksi</span><small className="admin-cell-sub">{company.memberCount} anggota · {company.accountCount} rekening · {company.marketplaceConnectionCount} toko</small></td>
                    <td><Link className="btn btn-ghost btn-sm" href={`/admin/companies/${company.id}`}><Eye size={16} /> Detail</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data ? (
          <div className="admin-pagination">
            <span>{data.pagination.total} perusahaan · halaman {data.pagination.page} dari {data.pagination.totalPages}</span>
            <div>
              <button className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={16} /></button>
              <button className="btn btn-secondary btn-sm" disabled={page >= data.pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)}><ChevronRight size={16} /></button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
