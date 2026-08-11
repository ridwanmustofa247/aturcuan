'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, HandCoins, RotateCcw, Settings2, ShieldCheck, WalletCards, X } from 'lucide-react';
import CurrencyInput from '@/components/CurrencyInput';
import UpgradePrompt from '@/components/UpgradePrompt';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';
import { formatCurrency } from '@/lib/utils';

export type AdvancePocketOption = {
  id: string;
  name: string;
  color: string;
  accountId?: string | null;
  minimumSafeBalance?: number | null;
  account?: { id: string; name: string; color: string; type: string } | null;
};

export type AdvancePocketBalance = {
  displayBalance?: number;
  balance: number;
  accountBalance: number | null;
};

type Payment = {
  id: string;
  amount: number;
  status: 'CONFIRMED' | 'REVERSED';
  date: string;
};

type Advance = {
  id: string;
  lenderPocketId: string | null;
  borrowerPocketId: string | null;
  lenderPocketName: string;
  borrowerPocketName: string;
  lenderPocketColor: string | null;
  borrowerPocketColor: string | null;
  lenderAccountName: string;
  borrowerAccountName: string;
  principalAmount: number;
  outstandingAmount: number;
  paidAmount: number;
  status: 'ACTIVE' | 'PARTIALLY_REPAID' | 'SETTLED' | 'REVERSED' | 'CANCELLED';
  reason?: string | null;
  date: string;
  repayments: Payment[];
};

type Recommendation = {
  id: string;
  borrowerPocketId: string;
  borrowerPocketName: string;
  amount: number;
  safeBalance: number;
  currentBalance: number;
  allocations: { pocketAdvanceId: string; lenderPocketName: string; amount: number }[];
};

type Payload = {
  advances: Advance[];
  recommendations: Recommendation[];
  canCreate: boolean;
};

const today = () => new Date().toISOString().slice(0, 10);

function statusLabel(status: Advance['status']) {
  if (status === 'PARTIALLY_REPAID') return 'Dibayar sebagian';
  if (status === 'SETTLED') return 'Lunas';
  if (status === 'REVERSED') return 'Direversal';
  if (status === 'CANCELLED') return 'Dibatalkan';
  return 'Aktif';
}

export default function PocketAdvancesPanel({
  pockets,
  balances,
  onChanged,
}: {
  pockets: AdvancePocketOption[];
  balances: Record<string, AdvancePocketBalance>;
  onChanged: () => Promise<unknown> | unknown;
}) {
  const guardedFetch = useGuardedFetch();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [filter, setFilter] = useState<'ACTIVE' | 'SETTLED' | 'ALL'>('ACTIVE');
  const [modal, setModal] = useState<'create' | 'repay' | 'safe' | null>(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({
    lenderPocketId: '',
    borrowerPocketId: '',
    amount: '',
    date: today(),
    reason: '',
  });
  const [repayForm, setRepayForm] = useState({
    borrowerPocketId: '',
    amount: '',
    date: today(),
    note: '',
    requestKey: '',
  });
  const [safeForm, setSafeForm] = useState({ pocketId: '', amount: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/pocket-advances', { cache: 'no-store' });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || 'Gagal memuat talangan');
      setData(body);
      setError('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Gagal memuat talangan');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const balanceOf = (id: string | null) => {
    const row = id ? balances[id] : null;
    return row?.displayBalance ?? row?.balance ?? 0;
  };

  const active = useMemo(
    () => data?.advances.filter((row) => ['ACTIVE', 'PARTIALLY_REPAID'].includes(row.status)) ?? [],
    [data]
  );
  const visible = useMemo(() => {
    if (filter === 'ALL') return data?.advances ?? [];
    if (filter === 'SETTLED') return data?.advances.filter((row) => row.status === 'SETTLED') ?? [];
    return active;
  }, [active, data, filter]);
  const outstanding = active.reduce((sum, row) => sum + row.outstandingAmount, 0);

  const refresh = async () => {
    await Promise.all([load(), Promise.resolve(onChanged())]);
  };

  const openCreate = () => {
    const lender = pockets.find((row) => balanceOf(row.id) > 0) ?? pockets[0];
    setCreateForm({
      lenderPocketId: lender?.id ?? '',
      borrowerPocketId: pockets.find((row) => row.id !== lender?.id)?.id ?? '',
      amount: '',
      date: today(),
      reason: '',
    });
    setError('');
    setModal('create');
  };

  const openRepay = (borrowerPocketId: string, amount?: number) => {
    const suggestion = data?.recommendations.find((row) => row.borrowerPocketId === borrowerPocketId);
    setRepayForm({
      borrowerPocketId,
      amount: String(amount ?? suggestion?.amount ?? ''),
      date: today(),
      note: '',
      requestKey: ('web:' + (suggestion?.id ?? data?.advances
        .filter((row) => row.borrowerPocketId === borrowerPocketId)
        .map((row) => row.id + '.' + row.outstandingAmount)
        .join(':') ?? borrowerPocketId)).slice(0, 191),
    });
    setError('');
    setModal('repay');
  };

  const openSafe = (id?: string) => {
    const pocket = pockets.find((row) => row.id === id) ?? pockets[0];
    setSafeForm({
      pocketId: pocket?.id ?? '',
      amount: pocket?.minimumSafeBalance == null ? '' : String(pocket.minimumSafeBalance),
    });
    setError('');
    setModal('safe');
  };

  const post = async (url: string, body?: unknown, sensitive = false) => {
    const run = sensitive ? guardedFetch : fetch;
    const response = await run(url, {
      method: 'POST',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error || 'Permintaan gagal diproses');
    return payload;
  };

  const submitCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setWorking(true);
    try {
      await post('/api/pocket-advances', createForm);
      setModal(null);
      await refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Gagal membuat talangan');
    } finally {
      setWorking(false);
    }
  };

  const submitRepayment = async (event: React.FormEvent) => {
    event.preventDefault();
    setWorking(true);
    try {
      await post('/api/pocket-advance-repayments', repayForm);
      setModal(null);
      await refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Gagal mencatat pengembalian');
    } finally {
      setWorking(false);
    }
  };

  const submitSafe = async (event: React.FormEvent) => {
    event.preventDefault();
    setWorking(true);
    try {
      const response = await fetch(`/api/allocation-categories/${safeForm.pocketId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minimumSafeBalance: safeForm.amount === '' ? null : Number(safeForm.amount) }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || 'Gagal menyimpan saldo aman');
      setModal(null);
      await refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Gagal menyimpan saldo aman');
    } finally {
      setWorking(false);
    }
  };

  const reverseAdvance = async (advance: Advance) => {
    if (!confirm(`Reverse talangan ${advance.lenderPocketName} ke ${advance.borrowerPocketName}?`)) return;
    setWorking(true);
    try {
      await post(`/api/pocket-advances/${advance.id}/reverse`, undefined, true);
      await refresh();
    } catch (reverseError) {
      setError(reverseError instanceof Error ? reverseError.message : 'Gagal mereversal talangan');
    } finally {
      setWorking(false);
    }
  };

  const reversePayment = async (payment: Payment) => {
    if (!confirm('Reverse pengembalian ini? Sisa talangan akan bertambah kembali.')) return;
    setWorking(true);
    try {
      await post(`/api/pocket-advance-repayments/${payment.id}/reverse`, undefined, true);
      await refresh();
    } catch (reverseError) {
      setError(reverseError instanceof Error ? reverseError.message : 'Gagal mereversal pembayaran');
    } finally {
      setWorking(false);
    }
  };

  return (
    <section className="pocket-advance-shell" aria-labelledby="pocket-advance-title">
      <div className="pocket-advance-hero">
        <div>
          <span className="pocket-advance-eyebrow"><HandCoins size={15} /> Kontrol kas internal</span>
          <h2 id="pocket-advance-title">Talangan Antar Kantong</h2>
          <p>Pindahkan dana sementara tanpa mengubah income, expense, atau persentase alokasi.</p>
        </div>
        <div className="pocket-advance-total">
          <span>Total belum kembali</span>
          <strong>{formatCurrency(outstanding)}</strong>
          <small>{active.length} talangan aktif</small>
        </div>
      </div>

      {!data?.canCreate && !loading && (
        <UpgradePrompt message="Talangan Antar Kantong tersedia di paket Pro dan Business." />
      )}

      {data?.recommendations.map((row) => (
        <div className="pocket-advance-recommendation" key={row.id}>
          <ShieldCheck size={20} />
          <div>
            <strong>{formatCurrency(row.amount)} aman dikembalikan dari {row.borrowerPocketName}</strong>
            <p>Saldo {formatCurrency(row.currentBalance)} · saldo aman {formatCurrency(row.safeBalance)} · FIFO ke {row.allocations.length} talangan.</p>
          </div>
          <button className="btn btn-primary btn-sm" type="button" onClick={() => openRepay(row.borrowerPocketId, row.amount)}>
            Kembalikan
          </button>
        </div>
      ))}

      <div className="pocket-advance-toolbar">
        <div className="tabs pocket-advance-tabs" role="tablist" aria-label="Filter talangan">
          {(['ACTIVE', 'SETTLED', 'ALL'] as const).map((value) => (
            <button
              className={filter === value ? 'tab active' : 'tab'}
              type="button"
              role="tab"
              aria-selected={filter === value}
              key={value}
              onClick={() => setFilter(value)}
            >
              {value === 'ACTIVE' ? 'Aktif' : value === 'SETTLED' ? 'Lunas' : 'Semua'}
            </button>
          ))}
        </div>
        <div className="pocket-advance-actions">
          <button className="btn btn-secondary btn-sm" type="button" onClick={() => openSafe()} disabled={!pockets.length || !data?.canCreate}>
            <Settings2 size={15} /> Saldo Aman
          </button>
          <button className="btn btn-primary btn-sm" type="button" onClick={openCreate} disabled={pockets.length < 2 || !data?.canCreate}>
            <HandCoins size={15} /> Buat Talangan
          </button>
        </div>
      </div>

      {error && !modal && <div className="alert alert-danger">{error}</div>}
      {loading ? (
        <div className="pocket-advance-empty">Memuat talangan…</div>
      ) : visible.length === 0 ? (
        <div className="pocket-advance-empty">
          <WalletCards size={28} />
          <strong>{filter === 'ACTIVE' ? 'Tidak ada talangan aktif' : 'Belum ada riwayat'}</strong>
          <span>Talangan menjaga perpindahan sementara tetap terpisah dari transaksi usaha.</span>
        </div>
      ) : (
        <div className="pocket-advance-list">
          {visible.map((advance) => {
            const progress = advance.principalAmount
              ? Math.round(((advance.principalAmount - advance.outstandingAmount) / advance.principalAmount) * 100)
              : 0;
            const isExpanded = expanded === advance.id;
            const borrower = pockets.find((row) => row.id === advance.borrowerPocketId);
            return (
              <article className="pocket-advance-card" key={advance.id}>
                <button
                  className="pocket-advance-card-main"
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpanded(isExpanded ? null : advance.id)}
                >
                  <div className="pocket-advance-route">
                    <span style={{ '--pocket-color': advance.lenderPocketColor || '#f59e0b' } as React.CSSProperties}>{advance.lenderPocketName}</span>
                    <i><ArrowRight size={17} /></i>
                    <span style={{ '--pocket-color': advance.borrowerPocketColor || '#3b82f6' } as React.CSSProperties}>{advance.borrowerPocketName}</span>
                  </div>
                  <div className="pocket-advance-card-amount">
                    <span>Sisa</span>
                    <strong>{formatCurrency(advance.outstandingAmount)}</strong>
                  </div>
                  <span className={`pocket-advance-status pocket-advance-status--${advance.status.toLowerCase()}`}>
                    {statusLabel(advance.status)}
                  </span>
                </button>
                <div className="pocket-advance-progress" aria-label={`${progress}% dikembalikan`}>
                  <span style={{ width: `${progress}%` }} />
                </div>
                <div className="pocket-advance-meta">
                  <span>Pokok {formatCurrency(advance.principalAmount)}</span>
                  <span>{new Date(advance.date).toLocaleDateString('id-ID')}</span>
                  <span>{advance.lenderAccountName === advance.borrowerAccountName ? advance.lenderAccountName : `${advance.lenderAccountName} → ${advance.borrowerAccountName}`}</span>
                </div>

                {isExpanded && (
                  <div className="pocket-advance-detail">
                    {advance.reason && <p>{advance.reason}</p>}
                    <div className="pocket-advance-detail-grid">
                      <div><span>Sudah kembali</span><strong>{formatCurrency(advance.paidAmount)}</strong></div>
                      <div><span>Saldo borrower</span><strong>{formatCurrency(balanceOf(advance.borrowerPocketId))}</strong></div>
                      <div><span>Saldo aman</span><strong>{borrower?.minimumSafeBalance == null ? 'Belum diatur' : formatCurrency(borrower.minimumSafeBalance)}</strong></div>
                    </div>
                    {advance.repayments.length > 0 && (
                      <div className="pocket-advance-payments">
                        <strong>Riwayat pengembalian</strong>
                        {advance.repayments.map((payment) => (
                          <div key={payment.id}>
                            <span>{new Date(payment.date).toLocaleDateString('id-ID')}</span>
                            <b>{formatCurrency(payment.amount)}</b>
                            <span>{payment.status === 'REVERSED' ? 'Direversal' : 'Tercatat'}</span>
                            {payment.status === 'CONFIRMED' && (
                              <button className="btn-ghost" type="button" disabled={working} onClick={() => void reversePayment(payment)}>
                                <RotateCcw size={14} /> Reverse
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="pocket-advance-detail-actions">
                      {['ACTIVE', 'PARTIALLY_REPAID'].includes(advance.status) && advance.borrowerPocketId && (
                        <button className="btn btn-primary btn-sm" type="button" onClick={() => openRepay(advance.borrowerPocketId!)}>
                          Kembalikan
                        </button>
                      )}
                      {advance.borrowerPocketId && (
                        <button className="btn btn-secondary btn-sm" type="button" disabled={!data?.canCreate} onClick={() => openSafe(advance.borrowerPocketId!)}>
                          Atur Saldo Aman
                        </button>
                      )}
                      {['ACTIVE', 'PARTIALLY_REPAID'].includes(advance.status) && (
                        <button className="btn-ghost pocket-advance-reverse" type="button" disabled={working} onClick={() => void reverseAdvance(advance)}>
                          <RotateCcw size={14} /> Reverse talangan
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {modal && (
        <div className="modal-overlay">
          <div className="modal-content pocket-advance-modal" role="dialog" aria-modal="true">
            <div className="modal-header">
              <div>
                <h3>{modal === 'create' ? 'Buat Talangan' : modal === 'repay' ? 'Kembalikan Talangan' : 'Atur Saldo Aman'}</h3>
                <p>{modal === 'create' ? 'Periksa jalur dana sebelum mencatat.' : modal === 'repay' ? 'Nominal dibagi otomatis ke talangan tertua.' : 'Sistem menjaga batas ini sebelum memberi saran.'}</p>
              </div>
              <button className="btn-ghost" type="button" aria-label="Tutup" onClick={() => setModal(null)}><X size={18} /></button>
            </div>

            {modal === 'create' && (
              <form onSubmit={submitCreate}>
                <div className="modal-body">
                  <div className="form-group">
                    <label className="form-label" htmlFor="advance-lender">Dari kantong</label>
                    <select
                      id="advance-lender"
                      className="form-input"
                      value={createForm.lenderPocketId}
                      onChange={(event) => setCreateForm((form) => ({
                        ...form,
                        lenderPocketId: event.target.value,
                        borrowerPocketId: form.borrowerPocketId === event.target.value
                          ? pockets.find((row) => row.id !== event.target.value)?.id ?? ''
                          : form.borrowerPocketId,
                      }))}
                      required
                    >
                      {pockets.map((row) => <option key={row.id} value={row.id}>{row.name} · {formatCurrency(balanceOf(row.id))}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="advance-borrower">Ke kantong</label>
                    <select
                      id="advance-borrower"
                      className="form-input"
                      value={createForm.borrowerPocketId}
                      onChange={(event) => setCreateForm((form) => ({ ...form, borrowerPocketId: event.target.value }))}
                      required
                    >
                      {pockets.filter((row) => row.id !== createForm.lenderPocketId).map((row) => (
                        <option key={row.id} value={row.id}>{row.name} · {formatCurrency(balanceOf(row.id))}</option>
                      ))}
                    </select>
                  </div>
                  <div className="pocket-advance-preview">
                    <span>{pockets.find((row) => row.id === createForm.lenderPocketId)?.name || 'Pemberi'}</span>
                    <ArrowRight size={18} />
                    <span>{pockets.find((row) => row.id === createForm.borrowerPocketId)?.name || 'Penerima'}</span>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="advance-amount">Nominal</label>
                    <CurrencyInput id="advance-amount" value={createForm.amount} onValueChange={(amount) => setCreateForm((form) => ({ ...form, amount }))} placeholder="Rp0" required />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="advance-date">Tanggal</label>
                    <input id="advance-date" className="form-input" type="date" max={today()} value={createForm.date} onChange={(event) => setCreateForm((form) => ({ ...form, date: event.target.value }))} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="advance-reason">Catatan</label>
                    <textarea id="advance-reason" className="form-input" value={createForm.reason} onChange={(event) => setCreateForm((form) => ({ ...form, reason: event.target.value }))} placeholder="Contoh: kebutuhan operasional sementara" />
                  </div>
                  {error && <div className="alert alert-danger">{error}</div>}
                </div>
                <div className="modal-footer">
                  <button className="btn btn-secondary" type="button" onClick={() => setModal(null)}>Batal</button>
                  <button className="btn btn-primary" type="submit" disabled={working}>{working ? 'Mencatat…' : 'Catat Talangan'}</button>
                </div>
              </form>
            )}

            {modal === 'repay' && (
              <form onSubmit={submitRepayment}>
                <div className="modal-body">
                  <div className="pocket-advance-preview pocket-advance-preview--repay">
                    <span>{pockets.find((row) => row.id === repayForm.borrowerPocketId)?.name || 'Borrower'}</span>
                    <ArrowRight size={18} />
                    <span>Lender tertua lebih dulu</span>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="repay-amount">Nominal pengembalian</label>
                    <CurrencyInput id="repay-amount" value={repayForm.amount} onValueChange={(amount) => setRepayForm((form) => ({ ...form, amount }))} placeholder="Rp0" required />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="repay-date">Tanggal</label>
                    <input id="repay-date" className="form-input" type="date" max={today()} value={repayForm.date} onChange={(event) => setRepayForm((form) => ({ ...form, date: event.target.value }))} required />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="repay-note">Catatan</label>
                    <input id="repay-note" className="form-input" value={repayForm.note} onChange={(event) => setRepayForm((form) => ({ ...form, note: event.target.value }))} placeholder="Opsional" />
                  </div>
                  {error && <div className="alert alert-danger">{error}</div>}
                </div>
                <div className="modal-footer">
                  <button className="btn btn-secondary" type="button" onClick={() => setModal(null)}>Nanti</button>
                  <button className="btn btn-primary" type="submit" disabled={working}>{working ? 'Mencatat…' : 'Konfirmasi Pengembalian'}</button>
                </div>
              </form>
            )}

            {modal === 'safe' && (
              <form onSubmit={submitSafe}>
                <div className="modal-body">
                  <div className="form-group">
                    <label className="form-label" htmlFor="safe-pocket">Kantong</label>
                    <select
                      id="safe-pocket"
                      className="form-input"
                      value={safeForm.pocketId}
                      onChange={(event) => {
                        const pocket = pockets.find((row) => row.id === event.target.value);
                        setSafeForm({ pocketId: event.target.value, amount: pocket?.minimumSafeBalance == null ? '' : String(pocket.minimumSafeBalance) });
                      }}
                    >
                      {pockets.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="safe-amount">Saldo aman</label>
                    <CurrencyInput id="safe-amount" value={safeForm.amount} onValueChange={(amount) => setSafeForm((form) => ({ ...form, amount }))} placeholder="Kosongkan untuk menonaktifkan saran" />
                  </div>
                  <p className="pocket-advance-safe-note">Saldo aman hanya menjadi batas pengembalian talangan, bukan batas pengeluaran biasa.</p>
                  {error && <div className="alert alert-danger">{error}</div>}
                </div>
                <div className="modal-footer">
                  <button className="btn btn-secondary" type="button" onClick={() => setModal(null)}>Batal</button>
                  <button className="btn btn-primary" type="submit" disabled={working}>{working ? 'Menyimpan…' : 'Simpan Saldo Aman'}</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
