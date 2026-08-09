'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  ChevronDown,
  CircleDollarSign,
  CircleOff,
  History,
  LockKeyhole,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/lib/utils';

type IncomeHistoryItem = {
  id: string;
  kind: 'INCOME_ALLOCATION';
  date: string;
  description: string;
  amount: number;
  sourceAccountName: string | null;
  mode: string;
  tracked: boolean;
  status: 'LOCKED';
  targets: {
    id: string;
    pocketName: string;
    pocketColor: string | null;
    targetAccountName: string | null;
    targetAccountColor: string | null;
    percentage: number;
    amount: number;
  }[];
};

type TransferHistoryItem = {
  id: string;
  kind: 'ALLOCATION_TRANSFER';
  date: string;
  description: string;
  amount: number;
  fromAccountName: string;
  fromAccountColor: string | null;
  toAccountName: string;
  toAccountColor: string | null;
  recommendationAmount: number | null;
  status: 'COMPLETED' | 'PARTIAL' | 'LEGACY';
};

type HistoryPayload = {
  items: (IncomeHistoryItem | TransferHistoryItem)[];
  summary: {
    income: number;
    transferred: number;
    pending: number;
    pendingCount: number;
  };
};

function statusLabel(status: TransferHistoryItem['status']) {
  if (status === 'PARTIAL') return 'Sebagian';
  if (status === 'LEGACY') return 'Riwayat lama';
  return 'Selesai';
}

export default function AllocationHistoryView() {
  const [data, setData] = useState<HistoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    fetch('/api/allocation-history?limit=100')
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Gagal memuat riwayat alokasi');
        if (active) setData(payload);
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Gagal memuat riwayat');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleExpanded = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (loading) {
    return <div className="glass-card allocation-history-empty">Memuat riwayat alokasi…</div>;
  }
  if (error) {
    return <div className="glass-card allocation-history-empty">{error}</div>;
  }
  if (!data) return null;

  return (
    <div className="allocation-history-view">
      <section className="allocation-history-summary">
        <div className="glass-card allocation-history-stat">
          <CircleDollarSign size={20} />
          <div>
            <span>Total income tersimpan</span>
            <strong className="currency">{formatCurrency(data.summary.income)}</strong>
          </div>
        </div>
        <div className="glass-card allocation-history-stat">
          <ArrowRightLeft size={20} />
          <div>
            <span>Transfer alokasi</span>
            <strong className="currency">{formatCurrency(data.summary.transferred)}</strong>
          </div>
        </div>
        <div className="glass-card allocation-history-stat allocation-history-stat--pending">
          <History size={20} />
          <div>
            <span>Saran masih tertunda</span>
            <strong className="currency">{formatCurrency(data.summary.pending)}</strong>
            <small>{data.summary.pendingCount} perpindahan dana</small>
          </div>
        </div>
      </section>

      <section className="allocation-history-note">
        <LockKeyhole size={19} />
        <p>
          Persentase dan rekening tujuan dikunci saat income dicatat. Perubahan aturan berikutnya
          tidak mengubah riwayat ini, dan saran yang belum selesai tetap dibawa ke bulan berikutnya.
        </p>
      </section>

      <section className="glass-card-static allocation-history-list">
        <div className="accounts-section-header">
          <div>
            <span className="accounts-section-eyebrow">Jejak alokasi</span>
            <h2>Riwayat Income & Transfer Alokasi</h2>
          </div>
        </div>

        {data.items.length === 0 ? (
          <div className="allocation-history-empty">
            Riwayat akan muncul setelah income atau transfer alokasi dicatat.
          </div>
        ) : (
          <div className="allocation-history-timeline">
            {data.items.map((item) => {
              if (item.kind === 'ALLOCATION_TRANSFER') {
                return (
                  <article className="allocation-history-item" key={item.id}>
                    <div className="allocation-history-icon allocation-history-icon--transfer">
                      <ArrowRightLeft size={18} />
                    </div>
                    <div className="allocation-history-main">
                      <div className="allocation-history-head">
                        <div>
                          <span>{formatDate(item.date)}</span>
                          <h3>Transfer alokasi</h3>
                        </div>
                        <span className={`allocation-status allocation-status--${item.status.toLowerCase()}`}>
                          {statusLabel(item.status)}
                        </span>
                      </div>
                      <div className="allocation-history-route">
                        <span
                          className="badge"
                          style={{
                            color: item.fromAccountColor || '#64748b',
                            background: `${item.fromAccountColor || '#64748b'}20`,
                          }}
                        >
                          {item.fromAccountName}
                        </span>
                        <ArrowRightLeft size={14} />
                        <span
                          className="badge"
                          style={{
                            color: item.toAccountColor || '#64748b',
                            background: `${item.toAccountColor || '#64748b'}20`,
                          }}
                        >
                          {item.toAccountName}
                        </span>
                        <strong className="currency">{formatCurrency(item.amount)}</strong>
                      </div>
                      <p>{item.description}</p>
                      {item.status === 'PARTIAL' && item.recommendationAmount ? (
                        <small>
                          Dari saran {formatCurrency(item.recommendationAmount)} — sisanya tetap
                          masuk rekomendasi berikutnya.
                        </small>
                      ) : null}
                    </div>
                  </article>
                );
              }

              const isUnallocated = item.mode === 'NONE';
              const isExpanded = expanded.has(item.id);
              return (
                <article className="allocation-history-item" key={item.id}>
                  <div className="allocation-history-icon">
                    {isUnallocated ? <CircleOff size={18} /> : <LockKeyhole size={18} />}
                  </div>
                  <div className="allocation-history-main">
                    <div className="allocation-history-head">
                      <div>
                        <span>{formatDate(item.date)}</span>
                        <h3>{item.description}</h3>
                      </div>
                      <span
                        className={
                          'allocation-status ' +
                          (isUnallocated
                            ? 'allocation-status--none'
                            : 'allocation-status--locked')
                        }
                      >
                        {isUnallocated ? 'Tanpa alokasi' : 'Aturan terkunci'}
                      </span>
                    </div>
                    <div className="allocation-history-income">
                      <span>Masuk ke {item.sourceAccountName || 'rekening belum dipilih'}</span>
                      <strong className="currency">+{formatCurrency(item.amount)}</strong>
                    </div>
                    {isUnallocated ? (
                      <p className="allocation-history-unallocated-note">
                        Pemasukan ini dipilih tanpa pembagian atau rekomendasi kantong.
                      </p>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="allocation-history-toggle"
                          onClick={() => toggleExpanded(item.id)}
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? 'Sembunyikan pembagian' : 'Lihat pembagian'}
                          <ChevronDown
                            size={16}
                            className={isExpanded ? 'is-open' : ''}
                          />
                        </button>
                        {isExpanded ? (
                          <div className="allocation-history-targets">
                            {item.targets.length ? (
                              item.targets.map((target) => (
                                <div key={target.id}>
                                  <span>
                                    <i
                                      style={{
                                        background: target.pocketColor || '#64748b',
                                      }}
                                    />
                                    {target.pocketName} (
                                    {target.percentage.toLocaleString('id-ID')}%)
                                    {target.targetAccountName
                                      ? ' → ' + target.targetAccountName
                                      : ' → belum ditautkan'}
                                  </span>
                                  <strong className="currency">
                                    {formatCurrency(target.amount)}
                                  </strong>
                                </div>
                              ))
                            ) : (
                              <p>Belum ada aturan alokasi saat income ini dicatat.</p>
                            )}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
