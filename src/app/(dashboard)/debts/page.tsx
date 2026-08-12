'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSession } from 'next-auth/react';
import { useSubscriptionCapabilities } from '@/components/SubscriptionCapabilitiesProvider';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  HandCoins,
  Calendar,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowUpDown,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';
import CurrencyInput from '@/components/CurrencyInput';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import ModalErrorAlert from '@/components/ModalErrorAlert';
import UpgradePrompt from '@/components/UpgradePrompt';
import SortableTh, { toggleSort } from '@/components/SortableTh';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';
import {
  buildFlatSchedule,
  formatInterestRate,
  type InterestPeriod,
} from '@/lib/debt-schedule';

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

interface DebtInstallment {
  id: string;
  sequence: number;
  dueDate: string;
  principalDue?: number;
  interestDue?: number;
  amountDue: number;
  paidAmount: number;
  status: 'OPEN' | 'PARTIAL' | 'PAID' | string;
}

interface DebtPayment {
  id: string;
  amount: number;
  date: string;
  note: string | null;
  account?: { id: string; name: string };
  installmentId?: string | null;
  installment?: { id: string; sequence: number } | null;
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
  tenorMonths?: number | null;
  interestRatePercent?: number;
  interestPeriod?: InterestPeriod | string;
  totalInterest?: number;
  totalPayable?: number;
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
  installments?: DebtInstallment[];
  nextInstallment?: DebtInstallment | null;
  payments?: DebtPayment[];
}

interface Summary {
  outstandingUtang: number;
  outstandingPiutang: number;
  dueSoonCount: number;
  openCount: number;
}

type TypeFilter = 'ALL' | 'UTANG' | 'PIUTANG';
type StatusFilter = 'ALL' | 'OPEN' | 'PARTIAL' | 'PAID' | 'CANCELED';
type PayMode = 'next' | 'custom' | 'settle';
type SortColumn =
  | 'type'
  | 'title'
  | 'contact'
  | 'account'
  | 'pocket'
  | 'tenor'
  | 'dueDate'
  | 'status'
  | 'remaining'
  | 'issueDate';
type SortDir = 'asc' | 'desc';
type SortPreset = 'newest' | 'due_asc' | 'remaining_desc' | 'remaining_asc' | '';

const STATUS_SORT_ORDER: Record<Debt['status'], number> = {
  OPEN: 0,
  PARTIAL: 1,
  PAID: 2,
  CANCELED: 3,
};

function getDebtSortPreset(column: SortColumn, direction: SortDir): SortPreset {
  if (column === 'issueDate' && direction === 'desc') return 'newest';
  if (column === 'dueDate' && direction === 'asc') return 'due_asc';
  if (column === 'remaining' && direction === 'desc') return 'remaining_desc';
  if (column === 'remaining' && direction === 'asc') return 'remaining_asc';
  return '';
}

function compareNullableDate(a: string | null | undefined, b: string | null | undefined) {
  const aTime = a ? new Date(a).getTime() : Number.POSITIVE_INFINITY;
  const bTime = b ? new Date(b).getTime() : Number.POSITIVE_INFINITY;
  return aTime - bTime;
}

const emptyDebtForm = {
  id: '',
  type: 'UTANG' as 'UTANG' | 'PIUTANG',
  title: '',
  description: '',
  contactId: '',
  accountId: '',
  allocationCategoryId: '',
  amount: '',
  tenorMonths: '',
  interestRatePercent: '',
  interestPeriod: 'MONTHLY' as InterestPeriod,
  issueDate: new Date().toISOString().split('T')[0],
  dueDate: '',
};

const emptyPayForm = {
  amount: '',
  accountId: '',
  allocationCategoryId: '',
  date: new Date().toISOString().split('T')[0],
  note: '',
  installmentId: '',
  mode: 'next' as PayMode,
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
  const guardedFetch = useGuardedFetch();
  const { status } = useSession();
  const { loading: capabilitiesLoading, features } = useSubscriptionCapabilities();
  const canUseDebts = features.debts;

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
  const [sortColumn, setSortColumn] = useState<SortColumn>('issueDate');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [error, setError] = useState('');

  const [debtModal, setDebtModal] = useState(false);
  const [debtModalError, setDebtModalError] = useState('');
  const [payModal, setPayModal] = useState(false);
  const [paymentFormError, setPaymentFormError] = useState('');
  const [detailDebt, setDetailDebt] = useState<Debt | null>(null);
  const [detailModalError, setDetailModalError] = useState('');
  const [debtForm, setDebtForm] = useState(emptyDebtForm);
  const [payForm, setPayForm] = useState(emptyPayForm);
  const [saving, setSaving] = useState(false);
  const [showNewContact, setShowNewContact] = useState(false);
  const [quickContact, setQuickContact] = useState({ name: '', phone: '' });
  const [savingContact, setSavingContact] = useState(false);

  const closeDebtModal = () => {
    setDebtModal(false);
    setDebtModalError('');
  };

  const closePaymentForm = () => {
    setPayModal(false);
    setPayForm(emptyPayForm);
    setPaymentFormError('');
  };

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

  const isDefaultSort = sortColumn === 'issueDate' && sortDir === 'desc';
  const sortPreset = getDebtSortPreset(sortColumn, sortDir);

  const handleColumnSort = (column: SortColumn) => {
    const defaultDir: SortDir =
      column === 'issueDate' || column === 'remaining' || column === 'tenor' ? 'desc' : 'asc';
    const next = toggleSort(sortColumn, sortDir, column, defaultDir);
    setSortColumn(next.column);
    setSortDir(next.direction);
  };

  const handlePresetSort = (preset: SortPreset) => {
    if (!preset) return;
    if (preset === 'newest') {
      setSortColumn('issueDate');
      setSortDir('desc');
    } else if (preset === 'due_asc') {
      setSortColumn('dueDate');
      setSortDir('asc');
    } else if (preset === 'remaining_desc') {
      setSortColumn('remaining');
      setSortDir('desc');
    } else if (preset === 'remaining_asc') {
      setSortColumn('remaining');
      setSortDir('asc');
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setSortColumn('issueDate');
    setSortDir('desc');
  };

  const hasActiveFilters = !!(searchQuery || typeFilter !== 'ALL' || statusFilter !== 'ALL');

  const sortedDebts = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...debts].sort((a, b) => {
      let cmp = 0;
      switch (sortColumn) {
        case 'type':
          cmp = a.type.localeCompare(b.type, 'id');
          break;
        case 'title':
          cmp = a.title.localeCompare(b.title, 'id');
          break;
        case 'contact':
          cmp = (a.contact?.name || '').localeCompare(b.contact?.name || '', 'id');
          break;
        case 'account':
          cmp = (a.account?.name || '').localeCompare(b.account?.name || '', 'id');
          break;
        case 'pocket':
          cmp = (a.openingTransaction?.allocationCategory?.name || '').localeCompare(
            b.openingTransaction?.allocationCategory?.name || '',
            'id'
          );
          break;
        case 'tenor':
          cmp = (a.tenorMonths || 0) - (b.tenorMonths || 0);
          break;
        case 'dueDate':
          cmp = compareNullableDate(a.dueDate, b.dueDate);
          break;
        case 'status':
          cmp = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
          break;
        case 'remaining':
          cmp = a.remainingAmount - b.remainingAmount;
          break;
        case 'issueDate':
        default:
          cmp = new Date(a.issueDate).getTime() - new Date(b.issueDate).getTime();
          break;
      }
      return cmp * dir;
    });
  }, [debts, sortColumn, sortDir]);

  useEffect(() => {
    if (status === 'loading') return;
    if (!canUseDebts) {
      setIsLoading(false);
      return;
    }
    fetchAll();
  }, [fetchAll, canUseDebts, status]);

  const openNewDebt = (type: 'UTANG' | 'PIUTANG' = 'UTANG') => {
    setError('');
    setDebtModalError('');
    const accountId = accounts[0]?.id || '';
    setDebtForm({
      ...emptyDebtForm,
      type,
      contactId: contacts[0]?.id || '',
      accountId,
      allocationCategoryId: autoPocketId(accountId),
    });
    setShowNewContact(contacts.length === 0);
    setQuickContact({ name: '', phone: '' });
    setDebtModal(true);
  };

  const openEditDebt = (d: Debt) => {
    setError('');
    setDebtModalError('');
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
      tenorMonths: d.tenorMonths ? String(d.tenorMonths) : '',
      interestRatePercent:
        d.interestRatePercent != null && d.interestRatePercent > 0
          ? String(d.interestRatePercent)
          : '',
      interestPeriod: (d.interestPeriod as InterestPeriod) || 'MONTHLY',
      issueDate: d.issueDate.split('T')[0],
      dueDate: d.dueDate ? d.dueDate.split('T')[0] : '',
    });
    setShowNewContact(false);
    setQuickContact({ name: '', phone: '' });
    setDebtModal(true);
  };

  const submitDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setDebtModalError('');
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
          tenorMonths: debtForm.tenorMonths ? Number(debtForm.tenorMonths) : null,
          interestRatePercent: debtForm.interestRatePercent
            ? Number(debtForm.interestRatePercent)
            : 0,
          interestPeriod: debtForm.interestPeriod,
          issueDate: debtForm.issueDate,
          dueDate: debtForm.dueDate || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Gagal menyimpan');
      closeDebtModal();
      await fetchDebts();
    } catch (err) {
      setDebtModalError(err instanceof Error ? err.message : 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const deleteDebt = async (id: string) => {
    if (!confirm('Hapus utang/piutang ini beserta catatan pembayarannya?')) return;
    const res = await guardedFetch(`/api/debts/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (detailDebt?.id === id) {
        setDetailDebt(null);
        setDetailModalError('');
        setPaymentFormError('');
      }
      await fetchDebts();
    } else {
      const body = await res.json().catch(() => null);
      const message = body?.error || 'Gagal menghapus';
      if (detailDebt?.id === id) setDetailModalError(message);
      else setError(message);
    }
  };

  const cancelDebt = async (id: string) => {
    if (!confirm('Batalkan utang/piutang ini?')) return;
    const res = await fetch(`/api/debts/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CANCELED' }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const message = body?.error || 'Gagal membatalkan utang/piutang';
      if (detailDebt?.id === id) setDetailModalError(message);
      else setError(message);
      return;
    }
    await fetchDebts();
    if (detailDebt?.id === id && body) {
      setDetailDebt(body);
      setDetailModalError('');
    }
  };

  const openPay = async (d: Debt) => {
    setDetailModalError('');
    setPaymentFormError('');
    const res = await fetch(`/api/debts/${d.id}`);
    let full = d;
    if (res.ok) {
      full = await res.json();
      setDetailDebt(full);
    } else {
      setDetailDebt(d);
    }
    const accountId = full.accountId || full.account?.id || accounts[0]?.id || '';
    const next =
      full.nextInstallment ||
      full.installments?.find((i) => i.status === 'OPEN' || i.status === 'PARTIAL') ||
      null;
    const nextRemaining = next
      ? Math.max(0, next.amountDue - next.paidAmount)
      : full.remainingAmount || d.remainingAmount || 0;
    setPayForm({
      ...emptyPayForm,
      accountId,
      allocationCategoryId: autoPocketId(accountId),
      amount: String(nextRemaining),
      installmentId: next?.id || '',
      mode: next ? 'next' : 'custom',
    });
    setPayModal(true);
  };

  const closeDetail = () => {
    setDetailDebt(null);
    closePaymentForm();
    setDetailModalError('');
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailDebt) return;
    setSaving(true);
    setPaymentFormError('');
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
          installmentId: payForm.mode === 'next' ? payForm.installmentId || null : null,
          settleRemaining: payForm.mode === 'settle',
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Gagal mencatat pembayaran');
      closePaymentForm();
      setDetailDebt(body.debt);
      await fetchDebts();
    } catch (err) {
      setPaymentFormError(
        err instanceof Error ? err.message : 'Gagal mencatat pembayaran'
      );
    } finally {
      setSaving(false);
    }
  };

  const deletePayment = async (paymentId: string) => {
    if (!detailDebt) return;
    if (!confirm('Hapus pembayaran ini? Transaksi kas terkait juga akan dihapus.')) return;
    const res = await guardedFetch(
      `/api/debts/${detailDebt.id}/payments?paymentId=${paymentId}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setDetailModalError(body?.error || 'Gagal menghapus pembayaran');
      return;
    }
    setDetailModalError('');
    const detailRes = await fetch(`/api/debts/${detailDebt.id}`);
    if (detailRes.ok) setDetailDebt(await detailRes.json());
    await fetchDebts();
  };

  const saveQuickContact = async () => {
    setSavingContact(true);
    setDebtModalError('');
    try {
      const name = quickContact.name.trim();
      if (name.length < 2) {
        throw new Error('Nama kontak minimal 2 karakter');
      }
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone: quickContact.phone.trim(),
          notes: '',
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || 'Gagal menambah kontak');
      await fetchContacts();
      setDebtForm((f) => ({ ...f, contactId: body.id }));
      setShowNewContact(false);
      setQuickContact({ name: '', phone: '' });
    } catch (err) {
      setDebtModalError(err instanceof Error ? err.message : 'Gagal menambah kontak');
    } finally {
      setSavingContact(false);
    }
  };

  const showDetail = async (d: Debt) => {
    closePaymentForm();
    setDetailModalError('');
    const res = await fetch(`/api/debts/${d.id}`);
    if (res.ok) setDetailDebt(await res.json());
    else setDetailDebt(d);
  };

  const schedulePreview = (() => {
    const principal = Number(debtForm.amount) || 0;
    const rate = Number(debtForm.interestRatePercent) || 0;
    const tenor = debtForm.tenorMonths ? Number(debtForm.tenorMonths) : rate > 0 ? 1 : 0;
    if (principal <= 0 || (rate <= 0 && !debtForm.tenorMonths)) return null;
    if (!tenor || tenor < 1) return null;
    try {
      return buildFlatSchedule({
        principal,
        ratePercent: rate,
        period: debtForm.interestPeriod,
        tenorMonths: tenor,
        issueDate: new Date(debtForm.issueDate || new Date().toISOString().split('T')[0]),
      });
    } catch {
      return null;
    }
  })();

  if (status !== 'loading' && !capabilitiesLoading && !canUseDebts) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">Utang & Piutang</h1>
            <p className="page-subtitle">Catat utang, piutang, dan pelunasan yang masuk ke kas</p>
          </div>
        </div>
        <UpgradePrompt message="Fitur utang & piutang belum aktif pada plan ini. Upgrade ke plan yang menyediakan akses untuk mencatat kontak, utang, piutang, dan pelunasan." />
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
        <DashboardHeaderActions>
          <button className="btn btn-primary" onClick={() => openNewDebt('UTANG')}>
            <Plus size={18} />{' '}
            <span className="dashboard-header-action-label" data-mobile-label="Tambah">Tambah</span>
          </button>
        </DashboardHeaderActions>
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
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <ArrowUpDown size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <select
            className="form-input"
            style={{ width: 'auto', minWidth: 170 }}
            value={sortPreset}
            onChange={(e) => handlePresetSort(e.target.value as SortPreset)}
            aria-label="Urutkan"
          >
            {!sortPreset && <option value="">Sortir kolom</option>}
            <option value="newest">Terbaru</option>
            <option value="due_asc">Jatuh tempo terdekat</option>
            <option value="remaining_desc">Sisa tertinggi</option>
            <option value="remaining_asc">Sisa terendah</option>
          </select>
        </div>
        {(hasActiveFilters || !isDefaultSort) && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
            Reset
          </button>
        )}
      </div>

      <div className="table-container glass-card-static">
        {isLoading ? (
          <div style={{ padding: 40, textAlign: 'center' }}>Memuat data...</div>
        ) : debts.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
            Belum ada utang atau piutang. Klik Tambah untuk mulai mencatat.
          </div>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <SortableTh
                  label="Tipe"
                  column="type"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Judul"
                  column="title"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Kontak"
                  column="contact"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Rekening"
                  column="account"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Kantong"
                  column="pocket"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                />
                <SortableTh
                  label="Tenor / Bunga"
                  column="tenor"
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
                  label="Sisa"
                  column="remaining"
                  activeColumn={sortColumn}
                  direction={sortDir}
                  onSort={handleColumnSort}
                  align="right"
                />
                <th style={{ width: 140, textAlign: 'center' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {sortedDebts.map((d) => {
                const pocket = d.openingTransaction?.allocationCategory;
                return (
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
                  <td>{d.account?.name || '-'}</td>
                  <td>
                    {pocket ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            background: pocket.color || 'var(--text-muted)',
                            flexShrink: 0,
                          }}
                        />
                        {pocket.name}
                      </span>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td>
                    {d.tenorMonths || (d.interestRatePercent && d.interestRatePercent > 0) ? (
                      <div style={{ fontSize: '0.8125rem', lineHeight: 1.35 }}>
                        <div>{d.tenorMonths ? `${d.tenorMonths} bln` : '-'}</div>
                        <div style={{ color: 'var(--text-secondary)' }}>
                          {formatInterestRate(
                            d.interestRatePercent || 0,
                            (d.interestPeriod as InterestPeriod) || 'MONTHLY'
                          )}
                        </div>
                      </div>
                    ) : (
                      '-'
                    )}
                  </td>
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
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Detail + payment (inline) */}
      {detailDebt && (
        <div className="modal-overlay" onClick={closeDetail}>
          <div
            className="modal-content debt-modal debt-detail-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="debt-detail-title"
          >
            <div className="modal-header">
              <div className="debt-modal-title-row">
                <span
                  className={`debt-modal-icon ${detailDebt.type === 'PIUTANG' ? 'debt-modal-icon--piutang' : ''}`}
                  aria-hidden="true"
                >
                  {detailDebt.type === 'UTANG' ? (
                    <ArrowDownLeft size={18} />
                  ) : (
                    <ArrowUpRight size={18} />
                  )}
                </span>
                <div>
                  <h2 id="debt-detail-title">
                    {detailDebt.type === 'UTANG' ? 'Utang' : 'Piutang'}: {detailDebt.title}
                  </h2>
                  <p className="debt-modal-subtitle">
                    {detailDebt.contact?.name}
                    {detailDebt.account?.name ? ` · ${detailDebt.account.name}` : ''}
                    {detailDebt.openingTransaction?.allocationCategory?.name
                      ? ` · ${detailDebt.openingTransaction.allocationCategory.name}`
                      : ''}
                  </p>
                </div>
              </div>
              <button type="button" className="btn-ghost" onClick={closeDetail} aria-label="Tutup">
                <X size={20} />
              </button>
            </div>

            <div className="modal-body">
              <ModalErrorAlert error={detailModalError} />
              <div className="debt-detail-summary">
                <div className="debt-detail-stat">
                  <span>Pokok</span>
                  <strong className="currency">{formatCurrency(detailDebt.amount)}</strong>
                </div>
                <div className="debt-detail-stat">
                  <span>Bunga</span>
                  <strong className="currency">
                    {formatCurrency(detailDebt.totalInterest || 0)}
                  </strong>
                </div>
                <div className="debt-detail-stat">
                  <span>Total</span>
                  <strong className="currency">
                    {formatCurrency(detailDebt.totalPayable || detailDebt.amount)}
                  </strong>
                </div>
                <div className="debt-detail-stat">
                  <span>Dibayar</span>
                  <strong className="currency">{formatCurrency(detailDebt.paidAmount)}</strong>
                </div>
                <div className="debt-detail-stat">
                  <span>Sisa</span>
                  <strong
                    className="currency"
                    style={{
                      color: detailDebt.type === 'UTANG' ? 'var(--rose)' : 'var(--emerald)',
                    }}
                  >
                    {formatCurrency(detailDebt.remainingAmount)}
                  </strong>
                </div>
              </div>

              {(detailDebt.tenorMonths ||
                (detailDebt.interestRatePercent && detailDebt.interestRatePercent > 0)) && (
                <p
                  style={{
                    margin: '0 0 12px',
                    fontSize: '0.8125rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {detailDebt.tenorMonths ? `Tenor ${detailDebt.tenorMonths} bulan` : 'Tanpa tenor'}
                  {' · '}
                  {formatInterestRate(
                    detailDebt.interestRatePercent || 0,
                    (detailDebt.interestPeriod as InterestPeriod) || 'MONTHLY'
                  )}
                </p>
              )}

              <div className="debt-detail-progress-wrap" aria-hidden="true">
                <div
                  className={`debt-detail-progress ${detailDebt.type === 'PIUTANG' ? 'is-piutang' : ''}`}
                  style={{
                    width: `${
                      (detailDebt.totalPayable || detailDebt.amount) > 0
                        ? Math.min(
                            100,
                            (detailDebt.paidAmount /
                              (detailDebt.totalPayable || detailDebt.amount)) *
                              100
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>

              <div style={{ marginBottom: 16 }}>{statusBadge(detailDebt.status)}</div>

              {(detailDebt.status === 'OPEN' || detailDebt.status === 'PARTIAL') && !payModal && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-primary" onClick={() => openPay(detailDebt)}>
                    <CreditCard size={16} />
                    {detailDebt.type === 'UTANG' ? 'Bayar utang' : 'Terima piutang'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => cancelDebt(detailDebt.id)}
                  >
                    Batalkan
                  </button>
                </div>
              )}

              {payModal && (detailDebt.status === 'OPEN' || detailDebt.status === 'PARTIAL') && (
                <form className="debt-pay-form" onSubmit={submitPayment}>
                  <ModalErrorAlert error={paymentFormError} />
                  <div className="debt-pay-form-header">
                    <strong>
                      {detailDebt.type === 'UTANG' ? 'Catat pembayaran' : 'Catat penerimaan'}
                    </strong>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        closePaymentForm();
                      }}
                      aria-label="Tutup form"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Mode</label>
                    <div className="debt-pay-mode">
                      <button
                        type="button"
                        className={`btn btn-sm ${payForm.mode === 'next' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => {
                          const next =
                            detailDebt.nextInstallment ||
                            detailDebt.installments?.find(
                              (i) => i.status === 'OPEN' || i.status === 'PARTIAL'
                            ) ||
                            null;
                          const amt = next
                            ? Math.max(0, next.amountDue - next.paidAmount)
                            : detailDebt.remainingAmount;
                          setPayForm((f) => ({
                            ...f,
                            mode: 'next',
                            installmentId: next?.id || '',
                            amount: String(amt),
                          }));
                        }}
                      >
                        Angsuran berikutnya
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${payForm.mode === 'custom' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setPayForm((f) => ({ ...f, mode: 'custom' }))}
                      >
                        Nominal custom
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${payForm.mode === 'settle' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() =>
                          setPayForm((f) => ({
                            ...f,
                            mode: 'settle',
                            amount: String(detailDebt.remainingAmount),
                            installmentId: '',
                          }))
                        }
                      >
                        Lunas sisa
                      </button>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="pay-amount">
                      Nominal
                    </label>
                    <CurrencyInput
                      id="pay-amount"
                      value={payForm.amount}
                      onValueChange={(v) =>
                        setPayForm((f) => ({ ...f, amount: v, mode: f.mode === 'settle' ? 'custom' : f.mode }))
                      }
                      required
                      disabled={payForm.mode === 'settle'}
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label" htmlFor="pay-account">
                      {detailDebt.type === 'UTANG' ? 'Dari rekening' : 'Ke rekening'}
                    </label>
                    <select
                      id="pay-account"
                      className="form-select"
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
                      <label className="form-label" htmlFor="pay-pocket">
                        Kantong
                      </label>
                      <select
                        id="pay-pocket"
                        className="form-select"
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
                    </div>
                  )}

                  <div className="debt-date-grid">
                    <div className="form-group">
                      <label className="form-label" htmlFor="pay-date">
                        Tanggal
                      </label>
                      <input
                        id="pay-date"
                        type="date"
                        className="form-input"
                        required
                        value={payForm.date}
                        onChange={(e) => setPayForm((f) => ({ ...f, date: e.target.value }))}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="pay-note">
                        Catatan
                        <span className="form-label-optional">opsional</span>
                      </label>
                      <input
                        id="pay-note"
                        className="form-input"
                        placeholder="Opsional"
                        value={payForm.note}
                        onChange={(e) => setPayForm((f) => ({ ...f, note: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="debt-pay-form-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={closePaymentForm}
                    >
                      Batal
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                      {saving ? 'Menyimpan...' : 'Simpan'}
                    </button>
                  </div>
                </form>
              )}

              {!!detailDebt.installments?.length && (
                <>
                  <h3 className="debt-detail-section-title">Jadwal angsuran</h3>
                  <div className="table-container" style={{ marginBottom: 8 }}>
                    <table className="data-table debt-installment-table">
                      <thead>
                        <tr>
                          <th>Ke</th>
                          <th>Jatuh tempo</th>
                          <th style={{ textAlign: 'right' }}>Tagihan</th>
                          <th style={{ textAlign: 'right' }}>Sisa</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailDebt.installments.map((row) => {
                          const remaining = Math.max(0, row.amountDue - row.paidAmount);
                          return (
                            <tr key={row.id}>
                              <td>{row.sequence}</td>
                              <td>{formatDate(row.dueDate)}</td>
                              <td className="currency" style={{ textAlign: 'right' }}>
                                {formatCurrency(row.amountDue)}
                              </td>
                              <td className="currency" style={{ textAlign: 'right' }}>
                                {formatCurrency(remaining)}
                              </td>
                              <td>
                                <span
                                  className="badge"
                                  style={{
                                    background:
                                      row.status === 'PAID'
                                        ? 'rgba(16,185,129,0.15)'
                                        : row.status === 'PARTIAL'
                                          ? 'rgba(245,158,11,0.15)'
                                          : 'rgba(59,130,246,0.12)',
                                    color:
                                      row.status === 'PAID'
                                        ? 'var(--emerald)'
                                        : row.status === 'PARTIAL'
                                          ? '#d97706'
                                          : 'var(--blue)',
                                  }}
                                >
                                  {row.status === 'PAID'
                                    ? 'Lunas'
                                    : row.status === 'PARTIAL'
                                      ? 'Sebagian'
                                      : 'Belum'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <h3 className="debt-detail-section-title">Riwayat pembayaran</h3>
              {!detailDebt.payments?.length ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', margin: 0 }}>
                  Belum ada pembayaran.
                </p>
              ) : (
                <ul className="debt-payment-list">
                  {detailDebt.payments.map((p) => (
                    <li key={p.id} className="debt-payment-item">
                      <div>
                        <div className="currency" style={{ fontWeight: 600 }}>
                          {formatCurrency(p.amount)}
                        </div>
                        <div className="debt-payment-meta">
                          {formatDate(p.date)} · {p.account?.name || 'Rekening'}
                          {p.installment?.sequence ? ` · Cicilan #${p.installment.sequence}` : ''}
                          {p.transaction?.allocationCategory?.name
                            ? ` · ${p.transaction.allocationCategory.name}`
                            : ''}
                          {p.note ? ` · ${p.note}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-ghost"
                        title="Hapus pembayaran"
                        onClick={() => deletePayment(p.id)}
                      >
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
        <div className="modal-overlay" onClick={closeDebtModal}>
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
                onClick={closeDebtModal}
                aria-label="Tutup"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={submitDebt}>
              <div className="modal-body">
                <ModalErrorAlert error={debtModalError} />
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
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <select
                      id="debt-contact"
                      className="form-select"
                      required={!showNewContact}
                      value={debtForm.contactId}
                      onChange={(e) => setDebtForm((f) => ({ ...f, contactId: e.target.value }))}
                      disabled={showNewContact}
                      style={{ flex: 1 }}
                    >
                      <option value="">Pilih kontak</option>
                      {contacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.phone ? ` · ${c.phone}` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={`btn btn-sm ${showNewContact ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        setShowNewContact((v) => !v);
                        if (showNewContact) setQuickContact({ name: '', phone: '' });
                      }}
                      title="Tambah kontak baru"
                    >
                      <Plus size={16} />
                      {showNewContact ? 'Tutup' : 'Tambah kontak'}
                    </button>
                  </div>
                  {showNewContact && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: 12,
                        borderRadius: 8,
                        background: 'var(--bg-secondary)',
                        display: 'grid',
                        gap: 10,
                      }}
                    >
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" htmlFor="quick-contact-name">
                          Nama kontak baru
                        </label>
                        <input
                          id="quick-contact-name"
                          className="form-input"
                          minLength={2}
                          placeholder="Contoh: Budi Supplier"
                          value={quickContact.name}
                          onChange={(e) =>
                            setQuickContact((f) => ({ ...f, name: e.target.value }))
                          }
                        />
                      </div>
                      <div className="form-group" style={{ margin: 0 }}>
                        <label className="form-label" htmlFor="quick-contact-phone">
                          Telepon
                          <span className="form-label-optional">opsional</span>
                        </label>
                        <input
                          id="quick-contact-phone"
                          className="form-input"
                          type="tel"
                          placeholder="08xxxxxxxxxx"
                          value={quickContact.phone}
                          onChange={(e) =>
                            setQuickContact((f) => ({ ...f, phone: e.target.value }))
                          }
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setShowNewContact(false);
                            setQuickContact({ name: '', phone: '' });
                          }}
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={savingContact}
                          onClick={saveQuickContact}
                        >
                          {savingContact ? 'Menyimpan...' : 'Simpan kontak'}
                        </button>
                      </div>
                    </div>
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
                    Pokok
                  </label>
                  <CurrencyInput
                    id="debt-amount"
                    value={debtForm.amount}
                    onValueChange={(v) => setDebtForm((f) => ({ ...f, amount: v }))}
                    placeholder="0"
                    required
                  />
                  <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Nominal pokok yang masuk/keluar rekening saat dicatat.
                  </p>
                </div>

                <div className="debt-date-grid">
                  <div className="form-group">
                    <label className="form-label" htmlFor="debt-tenor">
                      Tenor (bulan)
                      <span className="form-label-optional">opsional</span>
                    </label>
                    <input
                      id="debt-tenor"
                      type="number"
                      className="form-input"
                      min={1}
                      max={360}
                      placeholder="Contoh: 6"
                      value={debtForm.tenorMonths}
                      disabled={!!debtForm.id && (debts.find((d) => d.id === debtForm.id)?.paidAmount || 0) > 0}
                      onChange={(e) =>
                        setDebtForm((f) => ({ ...f, tenorMonths: e.target.value }))
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="debt-interest-rate">
                      Bunga %
                      <span className="form-label-optional">opsional</span>
                    </label>
                    <input
                      id="debt-interest-rate"
                      type="number"
                      className="form-input"
                      min={0}
                      step="0.01"
                      placeholder="0"
                      value={debtForm.interestRatePercent}
                      disabled={!!debtForm.id && (debts.find((d) => d.id === debtForm.id)?.paidAmount || 0) > 0}
                      onChange={(e) =>
                        setDebtForm((f) => ({ ...f, interestRatePercent: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="debt-interest-period">
                    Periode bunga
                  </label>
                  <select
                    id="debt-interest-period"
                    className="form-select"
                    value={debtForm.interestPeriod}
                    disabled={!!debtForm.id && (debts.find((d) => d.id === debtForm.id)?.paidAmount || 0) > 0}
                    onChange={(e) =>
                      setDebtForm((f) => ({
                        ...f,
                        interestPeriod: e.target.value as InterestPeriod,
                      }))
                    }
                  >
                    <option value="DAILY">Harian (% / hari)</option>
                    <option value="MONTHLY">Bulanan (% / bulan)</option>
                    <option value="YEARLY">Tahunan (% / tahun)</option>
                  </select>
                </div>

                {schedulePreview && (
                  <div className="debt-schedule-preview">
                    <div>
                      <span>Total bunga</span>
                      <strong className="currency">
                        {formatCurrency(schedulePreview.totalInterest)}
                      </strong>
                    </div>
                    <div>
                      <span>Total tagihan</span>
                      <strong className="currency">
                        {formatCurrency(schedulePreview.totalPayable)}
                      </strong>
                    </div>
                    <div>
                      <span>Cicilan / bulan</span>
                      <strong className="currency">
                        {formatCurrency(
                          Math.round(schedulePreview.totalPayable / schedulePreview.tenorMonths)
                        )}
                      </strong>
                    </div>
                    {schedulePreview.dayCount != null && (
                      <p>
                        Dihitung dari {schedulePreview.dayCount} hari kalender (issue → jatuh tempo
                        terakhir).
                      </p>
                    )}
                  </div>
                )}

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
                    {schedulePreview && !debtForm.dueDate && (
                      <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        Otomatis: cicilan terakhir ({formatDate(schedulePreview.dueDate.toISOString())})
                      </p>
                    )}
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
                  onClick={closeDebtModal}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={
                    saving ||
                    !debtForm.contactId ||
                    !accounts.length ||
                    !debtForm.accountId ||
                    showNewContact
                  }
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
