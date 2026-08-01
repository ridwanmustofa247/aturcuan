'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Edit2, Eye, FileText, Plus, Search, WalletCards } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import SortableTh, { toggleSort } from '@/components/SortableTh';

type Invoice = {
  id: string;
  invoiceNumber: string;
  status: string;
  issueDate: string;
  dueDate: string;
  customerName: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
};

type Summary = {
  count: number;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
};

type SortColumn =
  | 'invoiceNumber'
  | 'customerName'
  | 'issueDate'
  | 'dueDate'
  | 'status'
  | 'totalAmount'
  | 'balanceDue';
type SortDir = 'asc' | 'desc';
type SortPreset = 'newest' | 'oldest' | 'total_desc' | 'balance_desc' | '';

const statusLabels: Record<string, string> = {
  DRAFT: 'Draft',
  SENT: 'Terkirim',
  PARTIAL: 'Dibayar sebagian',
  PAID: 'Lunas',
  OVERDUE: 'Jatuh tempo',
  CANCELED: 'Dibatalkan',
};

const statusClasses: Record<string, string> = {
  PAID: 'badge-emerald',
  PARTIAL: 'badge-amber',
  OVERDUE: 'badge-rose',
  CANCELED: '',
};

const STATUS_SORT_ORDER: Record<string, number> = {
  DRAFT: 0,
  SENT: 1,
  PARTIAL: 2,
  OVERDUE: 3,
  PAID: 4,
  CANCELED: 5,
};

function getInvoiceSortPreset(column: SortColumn, direction: SortDir): SortPreset {
  if (column === 'issueDate' && direction === 'desc') return 'newest';
  if (column === 'issueDate' && direction === 'asc') return 'oldest';
  if (column === 'totalAmount' && direction === 'desc') return 'total_desc';
  if (column === 'balanceDue' && direction === 'desc') return 'balance_desc';
  return '';
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value));
}

function invoiceHref(invoice: Invoice) {
  return invoice.status === 'DRAFT'
    ? `/invoices/${invoice.id}/edit`
    : `/invoices/${invoice.id}`;
}

export default function InvoicesView() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState<Summary>({
    count: 0,
    totalAmount: '0',
    paidAmount: '0',
    balanceDue: '0',
  });
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sortColumn, setSortColumn] = useState<SortColumn>('issueDate');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams();
      if (status !== 'all') query.set('status', status);
      if (search.trim()) query.set('search', search.trim());
      if (from) query.set('from', from);
      if (to) query.set('to', to);
      const response = await fetch(`/api/invoices?${query}`);
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Gagal memuat invoice');
      setInvoices(data.invoices || []);
      setSummary(
        data.summary || { count: 0, totalAmount: '0', paidAmount: '0', balanceDue: '0' }
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal memuat invoice');
    } finally {
      setLoading(false);
    }
  }, [from, search, status, to]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadInvoices(), 250);
    return () => window.clearTimeout(timer);
  }, [loadInvoices]);

  const isDefaultSort = sortColumn === 'issueDate' && sortDir === 'desc';
  const sortPreset = getInvoiceSortPreset(sortColumn, sortDir);
  const hasActiveFilters = !!(search || status !== 'all' || from || to);

  const handleColumnSort = (column: SortColumn) => {
    const defaultDir: SortDir =
      column === 'issueDate' || column === 'totalAmount' || column === 'balanceDue'
        ? 'desc'
        : 'asc';
    const next = toggleSort(sortColumn, sortDir, column, defaultDir);
    setSortColumn(next.column);
    setSortDir(next.direction);
  };

  const handlePresetSort = (preset: SortPreset) => {
    if (!preset) return;
    if (preset === 'newest') {
      setSortColumn('issueDate');
      setSortDir('desc');
    } else if (preset === 'oldest') {
      setSortColumn('issueDate');
      setSortDir('asc');
    } else if (preset === 'total_desc') {
      setSortColumn('totalAmount');
      setSortDir('desc');
    } else if (preset === 'balance_desc') {
      setSortColumn('balanceDue');
      setSortDir('desc');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatus('all');
    setFrom('');
    setTo('');
    setSortColumn('issueDate');
    setSortDir('desc');
  };

  const sortedInvoices = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...invoices].sort((a, b) => {
      let cmp = 0;
      switch (sortColumn) {
        case 'invoiceNumber':
          cmp = a.invoiceNumber.localeCompare(b.invoiceNumber, 'id', { numeric: true });
          break;
        case 'customerName':
          cmp = a.customerName.localeCompare(b.customerName, 'id');
          break;
        case 'dueDate':
          cmp = new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
          break;
        case 'status':
          cmp =
            (STATUS_SORT_ORDER[a.status] ?? 99) - (STATUS_SORT_ORDER[b.status] ?? 99);
          break;
        case 'totalAmount':
          cmp = Number(a.totalAmount) - Number(b.totalAmount);
          break;
        case 'balanceDue':
          cmp = Number(a.balanceDue) - Number(b.balanceDue);
          break;
        case 'issueDate':
        default:
          cmp = new Date(a.issueDate).getTime() - new Date(b.issueDate).getTime();
          break;
      }
      return cmp * dir;
    });
  }, [invoices, sortColumn, sortDir]);

  const cards = [
    { label: 'Total invoice', value: summary.totalAmount, icon: FileText },
    { label: 'Sudah diterima', value: summary.paidAmount, icon: WalletCards },
    { label: 'Sisa tagihan', value: summary.balanceDue, icon: WalletCards },
  ];

  return (
    <div>
      {error && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 18 }}>
        {cards.map(({ label, value, icon: Icon }) => (
          <div className="glass-card-static" style={{ padding: 18 }} key={label}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)', marginBottom: 8 }}><span>{label}</span><Icon size={18} /></div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{formatCurrency(Number(value))}</div>
            {label === 'Total invoice' && (
              <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: 4 }}>
                {summary.count} invoice aktif
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="filter-bar" style={{ flexWrap: 'wrap' }}>
        <div className="search-wrapper">
          <Search size={18} />
          <input className="search-input" placeholder="Cari nomor atau pelanggan…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <select className="form-input" style={{ width: 'auto', minWidth: 160 }} value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="all">Semua status</option>
          {Object.entries(statusLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
        <input type="date" className="form-input" style={{ width: 'auto' }} value={from} onChange={(event) => setFrom(event.target.value)} aria-label="Tanggal mulai" />
        <input type="date" className="form-input" style={{ width: 'auto' }} value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} aria-label="Tanggal akhir" />
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ArrowUpDown size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <select
            className="form-input"
            style={{ width: 'auto', minWidth: 160 }}
            value={sortPreset}
            onChange={(event) => handlePresetSort(event.target.value as SortPreset)}
            aria-label="Urutkan"
          >
            {!sortPreset && <option value="">Sortir kolom</option>}
            <option value="newest">Terbaru</option>
            <option value="oldest">Terlama</option>
            <option value="total_desc">Total tertinggi</option>
            <option value="balance_desc">Sisa tertinggi</option>
          </select>
        </div>
        {(hasActiveFilters || !isDefaultSort) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
            Reset
          </button>
        )}
        <DashboardHeaderActions>
          <Link href="/invoices/new" className="btn btn-primary">
            <Plus size={18} />{' '}
            <span className="dashboard-header-action-label" data-mobile-label="Buat">
              Buat Invoice
            </span>
          </Link>
        </DashboardHeaderActions>
      </div>

      <div className="table-container glass-card-static">
        {loading ? (
          <div className="empty-state">Memuat invoice…</div>
        ) : invoices.length === 0 ? (
          <div className="empty-state">Belum ada invoice yang sesuai filter.</div>
        ) : (
          <table className="data-table" style={{ minWidth: 920 }}>
            <thead>
              <tr>
                <SortableTh
                  label="Nomor"
                  column="invoiceNumber"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Pelanggan"
                  column="customerName"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Terbit"
                  column="issueDate"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Jatuh tempo"
                  column="dueDate"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Status"
                  column="status"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Total"
                  column="totalAmount"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                  align="right"
                />
                <SortableTh
                  label="Sisa"
                  column="balanceDue"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                  align="right"
                />
                <th style={{ textAlign: 'center' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {sortedInvoices.map((invoice) => {
                const href = invoiceHref(invoice);
                const isDraft = invoice.status === 'DRAFT';
                return (
                  <tr key={invoice.id}>
                    <td>
                      <Link
                        href={href}
                        style={{ fontWeight: 700, color: 'var(--primary)', textDecoration: 'underline' }}
                      >
                        {invoice.invoiceNumber}
                      </Link>
                      {isDraft && (
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: 2 }}>
                          Klik untuk edit draft
                        </div>
                      )}
                    </td>
                    <td>{invoice.customerName}</td>
                    <td>{displayDate(invoice.issueDate)}</td>
                    <td>{displayDate(invoice.dueDate)}</td>
                    <td>
                      <span className={`badge ${statusClasses[invoice.status] || ''}`}>
                        {statusLabels[invoice.status] || invoice.status}
                      </span>
                    </td>
                    <td className="currency" style={{ textAlign: 'right' }}>
                      {formatCurrency(Number(invoice.totalAmount))}
                    </td>
                    <td className="currency" style={{ textAlign: 'right' }}>
                      {formatCurrency(Number(invoice.balanceDue))}
                    </td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <Link
                        href={href}
                        className="btn btn-secondary btn-sm"
                        title={isDraft ? 'Edit draft' : 'Lihat invoice'}
                        aria-label={
                          isDraft
                            ? `Edit draft ${invoice.invoiceNumber}`
                            : `Lihat ${invoice.invoiceNumber}`
                        }
                      >
                        {isDraft ? <Edit2 size={14} /> : <Eye size={14} />}
                        {isDraft ? 'Edit' : 'Lihat'}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
