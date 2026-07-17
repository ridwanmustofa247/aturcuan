'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Receipt, Search, X } from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';

type TxRow = {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: string;
  categoryName: string;
  categoryColor: string | null;
  accountName: string | null;
  allocationName: string | null;
  createdByName: string | null;
};

type Payload = {
  company: { id: string; name: string; accountType: string };
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  transactions: TxRow[];
};

export default function AdminCompanyTransactionsModal({
  companyId,
  companyName,
  onClose,
}: {
  companyId: string;
  companyName?: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState<Payload | null>(null);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [type, setType] = useState<'ALL' | 'INCOME' | 'EXPENSE'>('ALL');
  const [month, setMonth] = useState('');
  const [includeDebt, setIncludeDebt] = useState(false);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '50',
      });
      if (type !== 'ALL') params.set('type', type);
      if (search.trim()) params.set('search', search.trim());
      if (month) params.set('month', month);
      if (includeDebt) params.set('includeDebt', '1');

      const res = await fetch(`/api/admin/companies/${companyId}/transactions?${params}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Gagal memuat transaksi');
        setData(null);
        return;
      }
      setData(json);
    } catch {
      setError('Gagal memuat transaksi');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [companyId, page, type, search, month, includeDebt]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [type, search, month, includeDebt]);

  const titleName = data?.company.name || companyName || 'Workspace';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content"
        style={{ maxWidth: 960, width: '100%' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Receipt size={20} style={{ color: 'var(--accent-primary)' }} />
              <h2 style={{ margin: 0 }}>Daftar Transaksi</h2>
            </div>
            <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              {titleName}
              {data ? ` · ${data.total} transaksi` : ''}
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ paddingTop: 12 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              marginBottom: 16,
              alignItems: 'center',
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 200px', minWidth: 180 }}>
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-tertiary)',
                }}
              />
              <input
                className="form-input"
                style={{ paddingLeft: 34 }}
                placeholder="Cari deskripsi..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setSearch(searchInput);
                }}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setSearch(searchInput)}
            >
              Cari
            </button>
            <select
              className="form-select"
              style={{ width: 'auto', minWidth: 130 }}
              value={type}
              onChange={(e) => setType(e.target.value as 'ALL' | 'INCOME' | 'EXPENSE')}
            >
              <option value="ALL">Semua tipe</option>
              <option value="INCOME">Pemasukan</option>
              <option value="EXPENSE">Pengeluaran</option>
            </select>
            <input
              type="month"
              className="form-input"
              style={{ width: 'auto' }}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
            {month && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMonth('')}>
                Reset bulan
              </button>
            )}
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.85rem',
                color: 'var(--text-secondary)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={includeDebt}
                onChange={(e) => setIncludeDebt(e.target.checked)}
              />
              Sertakan utang/piutang
            </label>
          </div>

          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
              Memuat transaksi...
            </div>
          ) : error ? (
            <div className="alert alert-danger">{error}</div>
          ) : !data || data.transactions.length === 0 ? (
            <div className="empty-state" style={{ padding: '40px 0' }}>
              <p>Tidak ada transaksi untuk filter ini.</p>
            </div>
          ) : (
            <>
              <div style={{ overflowX: 'auto', maxHeight: '55vh' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>Deskripsi</th>
                      <th>Kategori</th>
                      <th>Rekening</th>
                      <th style={{ textAlign: 'right' }}>Jumlah</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.85rem' }}>
                          {formatDate(tx.date)}
                        </td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{tx.description}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                            {tx.allocationName ? `${tx.allocationName} · ` : ''}
                            {tx.createdByName || '—'}
                          </div>
                        </td>
                        <td style={{ fontSize: '0.85rem' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            {tx.categoryColor && (
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  background: tx.categoryColor,
                                }}
                              />
                            )}
                            {tx.categoryName}
                          </span>
                        </td>
                        <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          {tx.accountName || '—'}
                        </td>
                        <td
                          className="currency"
                          style={{
                            textAlign: 'right',
                            fontWeight: 700,
                            color: tx.type === 'INCOME' ? 'var(--emerald)' : 'var(--rose)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {tx.type === 'INCOME' ? '+' : '-'}
                          {formatCurrency(tx.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 16,
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Halaman {data.page} dari {data.totalPages}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={16} /> Sebelumnya
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={page >= data.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Berikutnya <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </>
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
