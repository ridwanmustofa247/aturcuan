'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  HandCoins,
  Users,
  Calendar,
  CreditCard,
  User,
  Phone,
  StickyNote,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';
import CurrencyInput from '@/components/CurrencyInput';
import UpgradePrompt from '@/components/UpgradePrompt';

interface Contact {
  id: string;
  name: string;
  phone: string | null;
  notes: string | null;
  _count?: { debts: number };
}

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
}

interface DebtPayment {
  id: string;
  amount: number;
  date: string;
  note: string | null;
  account?: { id: string; name: string };
  transactionId?: string | null;
  transaction?: {
    id: string;
    allocationCategoryId?: string | null;
    allocationCategory?: { id: string; name: string; color: string | null } | null;
  } | null;
}

interface AllocationPocket {
  id: string;
  name: string;
  color: string;
  accountId?: string | null;
}

interface Debt {
  id: string;
  type: 'UTANG' | 'PIUTANG';
  title: string;
  description: string;
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  issueDate: string;
  dueDate: string | null;
  status: 'OPEN' | 'PARTIAL' | 'PAID' | 'CANCELED';
  contact: Contact;
  contactId: string;
  accountId?: string | null;
  account?: { id: string; name: string; type: string } | null;
  openingTransaction?: {
    id: string;
    allocationCategoryId?: string | null;
    allocationCategory?: { id: string; name: string; color: string | null } | null;
  } | null;
  payments?: DebtPayment[];
}

interface Summary {
  outstandingUtang: number;
  outstandingPiutang: number;
  dueSoonCount: number;
  openCount: number;
}

type MainTab = 'debts' | 'contacts';
type TypeFilter = 'ALL' | 'UTANG' | 'PIUTANG';
type StatusFilter = 'ALL' | 'OPEN' | 'PARTIAL' | 'PAID' | 'CANCELED';

const emptyDebtForm = {
  id: '',
  type: 'UTANG' as 'UTANG' | 'PIUTANG',
  title: '',
  description: '',
  contactId: '',
  accountId: '',
  allocationCategoryId: '',
  amount: '',
  issueDate: new Date().toISOString().split('T')[0],
  dueDate: '',
};

const emptyContactForm = { id: '', name: '', phone: '', notes: '' };
const emptyPayForm = {
  amount: '',
  accountId: '',
  allocationCategoryId: '',
  date: new Date().toISOString().split('T')[0],
  note: '',
};

function statusBadge(status: Debt['status']) {
  const map: Record<Debt['status'], { label: string; bg: string; color: string }> = {
    OPEN: { label: 'Belum bayar', bg: 'rgba(59,130,246,0.12)', color: 'var(--blue)' },
    PARTIAL: { label: 'Sebagian', bg: 'rgba(245,158,11,0.15)', color: '#d97706' },
    PAID: { label: 'Lunas', bg: 'rgba(16,185,129,0.15)', color: 'var(--emerald)' },
    CANCELED: { label: 'Dibatalkan', bg: 'rgba(107,114,128,0.15)', color: 'var(--text-muted)' },
  };
  const s = map[status];
  return (
    <span className="badge" style={{ background: s.bg, color: s.color }}>
      {s.label}
    </span>
  );
}

export default function DebtsPage() {
  const { data: session, status } = useSession();
  const effectivePlan = (session?.user as { effectivePlan?: string } | undefined)?.effectivePlan ?? 'FREE';
  const canUseDebts = effectivePlan === 'PRO' || effectivePlan === 'BUSINESS';

  const [mainTab, setMainTab] = useState<MainTab>('debts');
  const [debts, setDebts] = useState<Debt[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [pockets, setPockets] = useState<AllocationPocket[]>([]);
  const [summary, setSummary] = useState<Summary>({
    outstandingUtang: 0,
    outstandingPiutang: 0,
    dueSoonCount: 0,
    openCount: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [error, setError] = useState('');

  const [debtModal, setDebtModal] = useState(false);
  const [contactModal, setContactModal] = useState(false);
  const [payModal, setPayModal] = useState(false);
  const [detailDebt, setDetailDebt] = useState<Debt | null>(null);
  const [debtForm, setDebtForm] = useState(emptyDebtForm);
  const [contactForm, setContactForm] = useState(emptyContactForm);
  const [payForm, setPayForm] = useState(emptyPayForm);
  const [saving, setSaving] = useState(false);

  const fetchDebts = useCallback(async () => {
    const params = new URLSearchParams();
    if (typeFilter !== 'ALL') params.set('type', typeFilter);
    if (statusFilter !== 'ALL') params.set('status', statusFilter);
    if (searchQuery.trim()) params.set('search', searchQuery.trim());
    const res = await fetch(`/api/debts?${params}`);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || 'Gagal memuat utang/piutang');
    }
    setDebts(data.debts || []);
    setSummary(
      data.summary || {
        outstandingUtang: 0,
        outstandingPiutang: 0,
        dueSoonCount: 0,
        openCount: 0,
      }
    );
  }, [typeFilter, statusFilter, searchQuery]);

  const fetchContacts = useCallback(async () => {
    const res = await fetch('/api/contacts');
    if (!res.ok) throw new Error('Gagal memuat kontak');
    const data = await res.json();
    setContacts(data.contacts || []);
  }, []);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const [, , accRes, pocketRes] = await Promise.all([
        fetchDebts(),
        fetchContacts(),
        fetch('/api/accounts'),
        fetch('/api/allocation-categories'),
      ]);
      if (accRes.ok) {
        const accData = await accRes.json();
        setAccounts(Array.isArray(accData) ? accData : accData.accounts || []);
      }
      if (pocketRes.ok) {
        setPockets(await pocketRes.json());
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memuat data';
      console.warn('[debts]', message);
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [fetchDebts, fetchContacts]);

  const pocketsForAccount = (accountId: string) =>
    pockets.filter((p) => p.accountId === accountId);

  const autoPocketId = (accountId: string) => {
    const linked = pocketsForAccount(accountId);
    return linked.length === 1 ? linked[0].id : '';
  };

  useEffect(() => {
    if (status === 'loading') return;
    if (!canUseDebts) {
      setIsLoading(false);
      return;
    }
    fetchAll();
  }, [fetchAll, canUseDebts, status]);

  const openNewDebt = (type: 'UTANG' | 'PIUTANG' = 'UTANG') => {
    const accountId = accounts[0]?.id || '';
    setDebtForm({
      ...emptyDebtForm,
      type,
      contactId: contacts[0]?.id || '',
      accountId,
      allocationCategoryId: autoPocketId(accountId),
    });
    setDebtModal(true);
  };

  const openEditDebt = (d: Debt) => {
    const accountId = d.accountId || d.account?.id || '';
    setDebtForm({
      id: d.id,
      type: d.type,
      title: d.title,
      description: d.description || '',
      contactId: d.contactId,
      accountId,
      allocationCategoryId:
        d.openingTransaction?.allocationCategoryId ||
        d.openingTransaction?.allocationCategory?.id ||
        autoPocketId(accountId),
      amount: String(d.amount),
      issueDate: d.issueDate.split('T')[0],
      dueDate: d.dueDate ? d.dueDate.split('T')[0] : '',
    });
    setDebtModal(true);
  };

  const submitDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (!debtForm.accountId) {
        throw new Error('Rekening wajib dipilih');
      }
      if (pocketsForAccount(debtForm.accountId).length >= 2 && !debtForm.allocationCategoryId) {
        throw new Error('Pilih kantong');
      }
      const isEdit = !!debtForm.id;
      const res = await fetch(isEdit ? `/api/debts/${debtForm.id}` : '/api/debts', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: debtForm.type,
          title: debtForm.title,
          description: debtForm.description,
          contactId: debtForm.contactId,
          accountId: debtForm.accountId,
          allocationCategoryId: debtForm.allocationCategoryId || null,
          amount: Number(debtForm.amount),
          issueDate: debtForm.issueDate,
          dueDate: debtForm.dueDate || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Gagal menyimpan');
      setDebtModal(false);
      await fetchDebts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const deleteDebt = async (id: string) => {
    if (!confirm('Hapus utang/piutang ini beserta catatan pembayarannya?')) return;
    const res = await fetch(`/api/debts/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (detailDebt?.id === id) setDetailDebt(null);
      await fetchDebts();
    } else {
      const body = await res.json().catch(() => null);
      setError(body?.error || 'Gagal menghapus');
    }
  };

  const cancelDebt = async (id: string) => {
    if (!confirm('Batalkan utang/piutang ini?')) return;
    const res = await fetch(`/api/debts/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CANCELED' }),
    });
    if (res.ok) {
      await fetchDebts();
      if (detailDebt?.id === id) {
        const updated = await res.json();
        setDetailDebt(updated);
      }
    }
  };

  const openPay = async (d: Debt) => {
    const res = await fetch(`/api/debts/${d.id}`);
    let full = d;
    if (res.ok) {
      full = await res.json();
      setDetailDebt(full);
    } else {
      setDetailDebt(d);
    }
    const accountId = full.accountId || full.account?.id || accounts[0]?.id || '';
    setPayForm({
      ...emptyPayForm,
      accountId,
      allocationCategoryId: autoPocketId(accountId),
      amount: String(full.remainingAmount || d.remainingAmount || ''),
    });
    setPayModal(true);
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailDebt) return;
    setSaving(true);
    setError('');
    try {
      if (pocketsForAccount(payForm.accountId).length >= 2 && !payForm.allocationCategoryId) {
        throw new Error('Pilih kantong');
      }
      const res = await fetch(`/api/debts/${detailDebt.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: Number(payForm.amount),
          accountId: payForm.accountId,
          allocationCategoryId: payForm.allocationCategoryId || null,
          date: payForm.date,
          note: payForm.note,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Gagal mencatat pembayaran');
      setPayModal(false);
      setDetailDebt(body.debt);
      await fetchDebts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencatat pembayaran');
    } finally {
      setSaving(false);
    }
  };

  const deletePayment = async (paymentId: string) => {
    if (!detailDebt) return;
    if (!confirm('Hapus pembayaran ini? Transaksi kas terkait juga akan dihapus.')) return;
    const res = await fetch(
      `/api/debts/${detailDebt.id}/payments?paymentId=${paymentId}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      const detailRes = await fetch(`/api/debts/${detailDebt.id}`);
      if (detailRes.ok) setDetailDebt(await detailRes.json());
      await fetchDebts();
    }
  };

  const submitContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const isEdit = !!contactForm.id;
      const res = await fetch(
        isEdit ? `/api/contacts/${contactForm.id}` : '/api/contacts',
        {
          method: isEdit ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: contactForm.name,
            phone: contactForm.phone,
            notes: contactForm.notes,
          }),
        }
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Gagal menyimpan kontak');
      setContactModal(false);
      await fetchContacts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kontak');
    } finally {
      setSaving(false);
    }
  };

  const deleteContact = async (id: string) => {
    if (!confirm('Hapus kontak ini?')) return;
    const res = await fetch(`/api/contacts/${id}`, { method: 'DELETE' });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      setError(body?.error || 'Gagal menghapus kontak');
      return;
    }
    await fetchContacts();
  };

  const showDetail = async (d: Debt) => {
    const res = await fetch(`/api/debts/${d.id}`);
    if (res.ok) setDetailDebt(await res.json());
    else setDetailDebt(d);
  };

  if (status !== 'loading' && !canUseDebts) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Utang & Piutang</h1>
            <p className="page-subtitle">Catat utang, piutang, dan pelunasan yang masuk ke kas</p>
          </div>
        </div>
        <UpgradePrompt message="Fitur utang & piutang tersedia di paket Pro dan Business. Upgrade untuk mencatat kontak, utang, piutang, dan pelunasan ke rekening." />
        <div className="glass-card debts-locked-preview">
          <div className="debts-locked-preview-icon" aria-hidden="true">
            <HandCoins size={28} />
          </div>
          <h2>Kelola kewajiban & tagihan pelanggan</h2>
          <p>
            Catat utang ke supplier, piutang dari pelanggan, pantau jatuh tempo, dan catat
            pelunasan langsung ke rekening usaha Anda.
          </p>
          <ul>
            <li>Kontak mitra / pelanggan</li>
            <li>Pelacakan sisa utang & piutang</li>
            <li>Pembayaran masuk ke kas & laporan</li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Utang & Piutang</h1>
          <p className="page-subtitle">Catat utang, piutang, dan pelunasan yang masuk ke kas</p>
        </div>
        {mainTab === 'debts' ? (
          <button className="btn btn-primary" onClick={() => openNewDebt('UTANG')}>
            <Plus size={18} /> Tambah
          </button>
        ) : (
          <button
            className="btn btn-primary"
            onClick={() => {
              setContactForm(emptyContactForm);
              setContactModal(true);
            }}
          >
            <Plus size={18} /> Tambah Kontak
          </button>
        )}
      </div>

      {error && (
        <div
          className="glass-card"
          style={{
            padding: '12px 16px',
            marginBottom: '16px',
            borderLeft: '3px solid var(--rose)',
            color: 'var(--rose)',
          }}
        >
          {error}
          <button
            type="button"
            className="btn-ghost"
            style={{ marginLeft: 8 }}
            onClick={() => setError('')}
          >
            Tutup
          </button>
        </div>
      )}

      <div className="stats-grid" style={{ marginBottom: '24px' }}>
        <div className="glass-card stat-card rose">
          <div className="stat-card-label">Sisa Utang</div>
          <div className="stat-card-value currency" style={{ color: 'var(--rose)' }}>
            {formatCurrency(summary.outstandingUtang)}
          </div>
        </div>
        <div className="glass-card stat-card emerald">
          <div className="stat-card-label">Sisa Piutang</div>
          <div className="stat-card-value currency" style={{ color: 'var(--emerald)' }}>
            {formatCurrency(summary.outstandingPiutang)}
          </div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-card-label">Jatuh tempo ≤7 hari</div>
          <div className="stat-card-value">{summary.dueSoonCount}</div>
        </div>
        <div className="glass-card stat-card">
          <div className="stat-card-label">Masih aktif</div>
          <div className="stat-card-value">{summary.openCount}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn ${mainTab === 'debts' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setMainTab('debts')}
        >
          <HandCoins size={16} /> Daftar
        </button>
        <button
          type="button"
          className={`btn ${mainTab === 'contacts' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setMainTab('contacts')}
        >
          <Users size={16} /> Kontak
        </button>
      </div>

      {mainTab === 'debts' && (
        <>
          <div className="filter-bar" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div className="search-wrapper">
              <Search size={18} />
              <input
                type="text"
                className="search-input"
                placeholder="Cari judul atau kontak..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="form-input"
              style={{ width: 'auto', minWidth: 120 }}
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
            >
              <option value="ALL">Semua tipe</option>
              <option value="UTANG">Utang</option>
              <option value="PIUTANG">Piutang</option>
            </select>
            <select
              className="form-input"
              style={{ width: 'auto', minWidth: 140 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="ALL">Semua status</option>
              <option value="OPEN">Belum bayar</option>
              <option value="PARTIAL">Sebagian</option>
              <option value="PAID">Lunas</option>
              <option value="CANCELED">Dibatalkan</option>
            </select>
          </div>

          <div className="table-container glass-card-static">
            {isLoading ? (
              <div style={{ padding: 40, textAlign: 'center' }}>Memuat data...</div>
            ) : debts.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
                Belum ada utang atau piutang. Mulai dengan menambahkan kontak, lalu catat
                utang/piutang.
              </div>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Tipe</th>
                    <th>Judul</th>
                    <th>Kontak</th>
                    <th>Jatuh tempo</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Sisa</th>
                    <th style={{ width: 140, textAlign: 'center' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {debts.map((d) => (
                    <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => showDetail(d)}>
                      <td>
                        <span
                          className="badge"
                          style={{
                            background:
                              d.type === 'UTANG'
                                ? 'rgba(244,63,94,0.12)'
                                : 'rgba(16,185,129,0.12)',
                            color: d.type === 'UTANG' ? 'var(--rose)' : 'var(--emerald)',
                          }}
                        >
                          {d.type === 'UTANG' ? 'Utang' : 'Piutang'}
                        </span>
                      </td>
                      <td style={{ fontWeight: 500 }}>{d.title}</td>
                      <td>{d.contact?.name}</td>
                      <td>
                        {d.dueDate ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Calendar size={14} /> {formatDate(d.dueDate)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td>{statusBadge(d.status)}</td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: 600,
                          color: d.type === 'UTANG' ? 'var(--rose)' : 'var(--emerald)',
                        }}
                        className="currency"
                      >
                        {formatCurrency(d.remainingAmount)}
                      </td>
                      <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                        {(d.status === 'OPEN' || d.status === 'PARTIAL') && (
                          <button
                            className="btn-ghost"
                            title="Catat pembayaran"
                            onClick={() => openPay(d)}
                          >
                            <CreditCard size={16} />
                          </button>
                        )}
                        {d.status !== 'CANCELED' && (
                          <button className="btn-ghost" onClick={() => openEditDebt(d)}>
                            <Edit2 size={16} />
                          </button>
                        )}
                        <button className="btn-ghost" onClick={() => deleteDebt(d.id)}>
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {mainTab === 'contacts' && (
        <div className="table-container glass-card-static">
          {contacts.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
              Belum ada kontak. Tambahkan supplier, pelanggan, atau pihak lain.
            </div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nama</th>
                  <th>Telepon</th>
                  <th>Catatan</th>
                  <th>Utang/Piutang</th>
                  <th style={{ width: 100, textAlign: 'center' }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {contacts.map((c) => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 500 }}>{c.name}</td>
                    <td>{c.phone || '-'}</td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
                      {c.notes || '-'}
                    </td>
                    <td>{c._count?.debts ?? 0}</td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        className="btn-ghost"
                        onClick={() => {
                          setContactForm({
                            id: c.id,
                            name: c.name,
                            phone: c.phone || '',
                            notes: c.notes || '',
                          });
                          setContactModal(true);
                        }}
                      >
                        <Edit2 size={16} />
                      </button>
                      <button className="btn-ghost" onClick={() => deleteContact(c.id)}>
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Detail panel */}
      {detailDebt && !payModal && (
        <div className="modal-overlay" onClick={() => setDetailDebt(null)}>
          <div
            className="modal glass-card"
            style={{ maxWidth: 560 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>
                {detailDebt.type === 'UTANG' ? 'Utang' : 'Piutang'}: {detailDebt.title}
              </h2>
              <button type="button" className="btn-ghost" onClick={() => setDetailDebt(null)}>
                <X size={20} />
              </button>
            </div>
            <div style={{ padding: '0 24px 24px' }}>
              <p style={{ margin: '0 0 8px', color: 'var(--text-secondary)' }}>
                Kontak: <strong>{detailDebt.contact?.name}</strong>
              </p>
              <p style={{ margin: '0 0 8px', color: 'var(--text-secondary)' }}>
                Rekening:{' '}
                <strong>{detailDebt.account?.name || 'Belum dikaitkan'}</strong>
              </p>
              <p style={{ margin: '0 0 8px' }}>
                Pokok {formatCurrency(detailDebt.amount)} · Dibayar{' '}
                {formatCurrency(detailDebt.paidAmount)} · Sisa{' '}
                <strong
                  style={{
                    color: detailDebt.type === 'UTANG' ? 'var(--rose)' : 'var(--emerald)',
                  }}
                >
                  {formatCurrency(detailDebt.remainingAmount)}
                </strong>
              </p>
              <div style={{ marginBottom: 12 }}>{statusBadge(detailDebt.status)}</div>
              {(detailDebt.status === 'OPEN' || detailDebt.status === 'PARTIAL') && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" onClick={() => openPay(detailDebt)}>
                    <CreditCard size={16} /> Catat pembayaran
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => cancelDebt(detailDebt.id)}
                  >
                    Batalkan
                  </button>
                </div>
              )}
              <h3 style={{ fontSize: '0.9375rem', marginBottom: 8 }}>Riwayat pembayaran</h3>
              {!detailDebt.payments?.length ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                  Belum ada pembayaran.
                </p>
              ) : (
                <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                  {detailDebt.payments.map((p) => (
                    <li
                      key={p.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 0',
                        borderBottom: '1px solid var(--border)',
                      }}
                    >
                      <div>
                        <div className="currency" style={{ fontWeight: 600 }}>
                          {formatCurrency(p.amount)}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {formatDate(p.date)} · {p.account?.name || 'Rekening'}
                          {p.note ? ` · ${p.note}` : ''}
                        </div>
                      </div>
                      <button className="btn-ghost" onClick={() => deletePayment(p.id)}>
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Debt modal */}
      {debtModal && (
        <div className="modal-overlay" onClick={() => setDebtModal(false)}>
          <div
            className="modal-content debt-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="debt-modal-title"
          >
            <div className="modal-header">
              <div className="debt-modal-title-row">
                <span
                  className={`debt-modal-icon ${debtForm.type === 'PIUTANG' ? 'debt-modal-icon--piutang' : ''}`}
                  aria-hidden="true"
                >
                  <HandCoins size={18} />
                </span>
                <div>
                  <h2 id="debt-modal-title">
                    {debtForm.id ? 'Edit Utang / Piutang' : 'Tambah Utang / Piutang'}
                  </h2>
                  <p className="debt-modal-subtitle">
                    {debtForm.type === 'UTANG'
                      ? 'Utang menambah saldo rekening yang dipilih.'
                      : 'Piutang mengurangi saldo rekening yang dipilih.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setDebtModal(false)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={submitDebt}>
              <div className="modal-body">
                {!debtForm.id && (
                  <div className="form-group">
                    <label className="form-label">Tipe</label>
                    <div className="debt-type-toggle" role="group" aria-label="Tipe">
                      <button
                        type="button"
                        className={`debt-type-option ${debtForm.type === 'UTANG' ? 'is-active is-utang' : ''}`}
                        onClick={() => setDebtForm((f) => ({ ...f, type: 'UTANG' }))}
                      >
                        <ArrowDownLeft size={16} />
                        <span>
                          <strong>Utang</strong>
                          <small>Saya berhutang</small>
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`debt-type-option ${debtForm.type === 'PIUTANG' ? 'is-active is-piutang' : ''}`}
                        onClick={() => setDebtForm((f) => ({ ...f, type: 'PIUTANG' }))}
                      >
                        <ArrowUpRight size={16} />
                        <span>
                          <strong>Piutang</strong>
                          <small>Orang berhutang</small>
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" htmlFor="debt-title">
                    Judul
                  </label>
                  <input
                    id="debt-title"
                    className="form-input"
                    required
                    autoFocus={!debtForm.id}
                    value={debtForm.title}
                    onChange={(e) => setDebtForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="Contoh: Belanja bahan ke supplier"
                  />
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="debt-contact">
                    Kontak
                  </label>
                  {contacts.length === 0 ? (
                    <div className="debt-contact-empty">
                      <div className="debt-contact-empty-copy">
                        <Users size={18} aria-hidden="true" />
                        <div>
                          <strong>Belum ada kontak</strong>
                          <p>Tambah kontak dulu sebelum mencatat utang atau piutang.</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setDebtModal(false);
                          setMainTab('contacts');
                          setContactForm(emptyContactForm);
                          setContactModal(true);
                        }}
                      >
                        <Plus size={16} />
                        Tambah Kontak
                      </button>
                    </div>
                  ) : (
                    <select
                      id="debt-contact"
                      className="form-select"
                      required
                      value={debtForm.contactId}
                      onChange={(e) => setDebtForm((f) => ({ ...f, contactId: e.target.value }))}
                    >
                      <option value="">Pilih kontak</option>
                      {contacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.phone ? ` · ${c.phone}` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="debt-account">
                    Rekening
                  </label>
                  {accounts.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                      Belum ada rekening. Tambahkan di menu Rekening dulu.
                    </p>
                  ) : (
                    <>
                      <select
                        id="debt-account"
                        className="form-select"
                        required
                        value={debtForm.accountId}
                        onChange={(e) => {
                          const accountId = e.target.value;
                          setDebtForm((f) => ({
                            ...f,
                            accountId,
                            allocationCategoryId: autoPocketId(accountId),
                          }));
                        }}
                      >
                        <option value="">Pilih rekening</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                      <p
                        style={{
                          margin: '6px 0 0',
                          fontSize: '0.75rem',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {debtForm.type === 'UTANG'
                          ? 'Uang masuk ke rekening & kantong ini saat dicatat.'
                          : 'Uang keluar dari rekening & kantong ini saat dicatat.'}
                      </p>
                    </>
                  )}
                </div>

                {pocketsForAccount(debtForm.accountId).length >= 2 && (
                  <div className="form-group">
                    <label className="form-label" htmlFor="debt-pocket">
                      Kantong
                    </label>
                    <select
                      id="debt-pocket"
                      className="form-select"
                      required
                      value={debtForm.allocationCategoryId}
                      onChange={(e) =>
                        setDebtForm((f) => ({ ...f, allocationCategoryId: e.target.value }))
                      }
                    >
                      <option value="">Pilih kantong</option>
                      {pocketsForAccount(debtForm.accountId).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Tidak dipecah % — seluruh nominal masuk ke kantong yang dipilih.
                    </p>
                  </div>
                )}

                <div className="form-group">
                  <label className="form-label" htmlFor="debt-amount">
                    Nominal
                  </label>
                  <CurrencyInput
                    id="debt-amount"
                    value={debtForm.amount}
                    onValueChange={(v) => setDebtForm((f) => ({ ...f, amount: v }))}
                    placeholder="0"
                    required
                  />
                </div>

                <div className="debt-date-grid">
                  <div className="form-group">
                    <label className="form-label" htmlFor="debt-issue-date">
                      Tanggal
                    </label>
                    <input
                      id="debt-issue-date"
                      type="date"
                      className="form-input"
                      required
                      value={debtForm.issueDate}
                      onChange={(e) => setDebtForm((f) => ({ ...f, issueDate: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="debt-due-date">
                      Jatuh tempo
                      <span className="form-label-optional">opsional</span>
                    </label>
                    <input
                      id="debt-due-date"
                      type="date"
                      className="form-input"
                      value={debtForm.dueDate}
                      onChange={(e) => setDebtForm((f) => ({ ...f, dueDate: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="debt-notes">
                    Catatan
                    <span className="form-label-optional">opsional</span>
                  </label>
                  <textarea
                    id="debt-notes"
                    className="form-input debt-notes-input"
                    rows={3}
                    placeholder="Keterangan tambahan (opsional)"
                    value={debtForm.description}
                    onChange={(e) => setDebtForm((f) => ({ ...f, description: e.target.value }))}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setDebtModal(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving || !contacts.length || !accounts.length || !debtForm.accountId}
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contact modal */}
      {contactModal && (
        <div className="modal-overlay" onClick={() => setContactModal(false)}>
          <div
            className="modal-content contact-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="contact-modal-title"
          >
            <div className="modal-header">
              <div className="contact-modal-title-row">
                <span className="contact-modal-icon" aria-hidden="true">
                  <Users size={18} />
                </span>
                <div>
                  <h2 id="contact-modal-title">
                    {contactForm.id ? 'Edit Kontak' : 'Tambah Kontak'}
                  </h2>
                  <p className="contact-modal-subtitle">
                    Simpan data orang atau pihak yang punya utang/piutang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setContactModal(false)}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={submitContact}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label" htmlFor="contact-name">
                    Nama
                  </label>
                  <div className="form-input-with-icon">
                    <User size={16} className="form-input-icon" aria-hidden="true" />
                    <input
                      id="contact-name"
                      className="form-input"
                      required
                      minLength={2}
                      autoFocus
                      placeholder="Contoh: Budi Supplier"
                      value={contactForm.name}
                      onChange={(e) => setContactForm((f) => ({ ...f, name: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="contact-phone">
                    Telepon
                    <span className="form-label-optional">opsional</span>
                  </label>
                  <div className="form-input-with-icon">
                    <Phone size={16} className="form-input-icon" aria-hidden="true" />
                    <input
                      id="contact-phone"
                      className="form-input"
                      type="tel"
                      inputMode="tel"
                      placeholder="08xxxxxxxxxx"
                      value={contactForm.phone}
                      onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="contact-notes">
                    Catatan
                    <span className="form-label-optional">opsional</span>
                  </label>
                  <div className="form-input-with-icon form-input-with-icon--textarea">
                    <StickyNote size={16} className="form-input-icon" aria-hidden="true" />
                    <textarea
                      id="contact-notes"
                      className="form-input"
                      rows={3}
                      placeholder="Catatan singkat, alamat, atau keterangan lain"
                      value={contactForm.notes}
                      onChange={(e) => setContactForm((f) => ({ ...f, notes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setContactModal(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment modal */}
      {payModal && detailDebt && (
        <div className="modal-overlay" onClick={() => setPayModal(false)}>
          <div className="modal glass-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {detailDebt.type === 'UTANG' ? 'Bayar utang' : 'Terima piutang'}
              </h2>
              <button type="button" className="btn-ghost" onClick={() => setPayModal(false)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={submitPayment} style={{ padding: '0 24px 24px' }}>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginTop: 0 }}>
                {detailDebt.title} · {detailDebt.contact?.name}
                <br />
                Sisa:{' '}
                <strong className="currency">{formatCurrency(detailDebt.remainingAmount)}</strong>
              </p>
              <div className="form-group">
                <label className="form-label">Nominal</label>
                <CurrencyInput
                  value={payForm.amount}
                  onValueChange={(v) => setPayForm((f) => ({ ...f, amount: v }))}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">
                  {detailDebt.type === 'UTANG' ? 'Dibayar dari rekening' : 'Diterima ke rekening'}
                </label>
                <select
                  className="form-input"
                  required
                  value={payForm.accountId}
                  onChange={(e) => {
                    const accountId = e.target.value;
                    setPayForm((f) => ({
                      ...f,
                      accountId,
                      allocationCategoryId: autoPocketId(accountId),
                    }));
                  }}
                >
                  <option value="">Pilih rekening</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              {pocketsForAccount(payForm.accountId).length >= 2 && (
                <div className="form-group">
                  <label className="form-label">Kantong</label>
                  <select
                    className="form-input"
                    required
                    value={payForm.allocationCategoryId}
                    onChange={(e) =>
                      setPayForm((f) => ({ ...f, allocationCategoryId: e.target.value }))
                    }
                  >
                    <option value="">Pilih kantong</option>
                    {pocketsForAccount(payForm.accountId).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Tidak dipecah % — seluruh nominal ke kantong yang dipilih.
                  </p>
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Tanggal</label>
                <input
                  type="date"
                  className="form-input"
                  required
                  value={payForm.date}
                  onChange={(e) => setPayForm((f) => ({ ...f, date: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Catatan</label>
                <input
                  className="form-input"
                  value={payForm.note}
                  onChange={(e) => setPayForm((f) => ({ ...f, note: e.target.value }))}
                />
              </div>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Akan otomatis membuat transaksi{' '}
                {detailDebt.type === 'UTANG' ? 'Pengeluaran (Bayar Utang)' : 'Pemasukan (Terima Piutang)'}
                .
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setPayModal(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan...' : 'Catat pembayaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
