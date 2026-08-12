'use client';

import Link from 'next/link';
import { use, useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Bell, CreditCard, Edit2, FileDown, Mail, Printer, Send, Trash2 } from 'lucide-react';
import CurrencyInput from '@/components/CurrencyInput';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';
import { formatCurrency } from '@/lib/utils';
import type { SerializedInvoiceDetail } from '@/lib/invoice-pdf';

type Payment = {
  id: string;
  amount: string;
  paymentDate: string;
  method: string | null;
  reference: string | null;
  note: string | null;
  account: { id: string; name: string; color: string | null };
  allocationCategory: { id: string; name: string; color: string | null } | null;
};

type Invoice = {
  id: string;
  invoiceNumber: string;
  status: string;
  version: number;
  issueDate: string;
  dueDate: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  customerTaxId: string | null;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  notes: string | null;
  terms: string | null;
  company: {
    name: string;
    address: string | null;
    phone: string | null;
  };
  items: Array<{
    id: string;
    lineNumber: number;
    productName: string;
    productSku: string | null;
    description: string | null;
    unit: string | null;
    quantity: string;
    unitPrice: string;
    discountAmount: string;
    taxRate: string;
    taxAmount: string;
    lineTotal: string;
  }>;
  paymentAllocations: Array<{ id: string; amount: string; payment: Payment }>;
};

type Account = { id: string; name: string; color: string | null };
type Pocket = { id: string; name: string; color: string | null; accountId: string | null };

const statusLabels: Record<string, string> = {
  DRAFT: 'Draft',
  SENT: 'Terkirim',
  PARTIAL: 'Dibayar sebagian',
  PAID: 'Lunas',
  OVERDUE: 'Jatuh tempo',
  CANCELED: 'Dibatalkan',
};

function displayDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value));
}

function todayKey() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const guardedFetch = useGuardedFetch();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [pockets, setPockets] = useState<Pocket[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayKey());
  const [accountId, setAccountId] = useState('');
  const [allocationCategoryId, setAllocationCategoryId] = useState('');
  const [method, setMethod] = useState('Transfer');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');

  const loadInvoice = useCallback(async () => {
    try {
      const response = await fetch(`/api/invoices/${id}`);
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Gagal memuat invoice');
      setInvoice(data);
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Gagal memuat invoice');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/invoices/${id}`)
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error || 'Gagal memuat invoice');
        if (active) setInvoice(data);
      })
      .catch((reason) => {
        if (active) {
          setFeedback(reason instanceof Error ? reason.message : 'Gagal memuat invoice');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    void Promise.all([
      fetch('/api/accounts').then((response) => response.json()),
      fetch('/api/allocation-categories').then((response) => response.json()),
    ]).then(([accountData, pocketData]) => {
      if (active) {
        setAccounts(Array.isArray(accountData) ? accountData : []);
        setPockets(Array.isArray(pocketData) ? pocketData : []);
      }
    });
    return () => {
      active = false;
    };
  }, [id]);

  const accountPockets = useMemo(
    () => pockets.filter((pocket) => pocket.accountId === accountId),
    [accountId, pockets]
  );

  const action = async (kind: 'issue' | 'cancel' | 'delete') => {
    if (!invoice) return;
    const prompt =
      kind === 'issue'
        ? 'Terbitkan invoice ini? Snapshot pelanggan dan item tidak akan berubah.'
        : kind === 'cancel'
          ? 'Batalkan invoice ini?'
          : 'Hapus draft invoice ini secara permanen?';
    if (!window.confirm(prompt)) return;
    setWorking(true);
    setFeedback('');
    try {
      const response = await fetch(
        kind === 'delete'
          ? `/api/invoices/${invoice.id}?version=${invoice.version}`
          : `/api/invoices/${invoice.id}/${kind}`,
        {
          method: kind === 'delete' ? 'DELETE' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          ...(kind === 'delete' ? {} : { body: JSON.stringify({ version: invoice.version }) }),
        }
      );
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Aksi gagal');
      if (kind === 'delete') {
        window.location.assign('/invoices');
        return;
      }
      await loadInvoice();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Aksi gagal');
    } finally {
      setWorking(false);
    }
  };

  const createPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!invoice) return;
    setWorking(true);
    setFeedback('');
    try {
      const response = await fetch(`/api/invoices/${invoice.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: invoice.version,
          amount,
          paymentDate,
          accountId,
          allocationCategoryId: allocationCategoryId || null,
          method,
          reference,
          note,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Gagal mencatat pembayaran');
      setAmount('');
      setReference('');
      setNote('');
      await loadInvoice();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Gagal mencatat pembayaran');
    } finally {
      setWorking(false);
    }
  };

  const deletePayment = async (payment: Payment) => {
    if (!invoice || !window.confirm(`Hapus pembayaran ${formatCurrency(Number(payment.amount))}?`)) return;
    setWorking(true);
    setFeedback('');
    try {
      const query = new URLSearchParams({
        paymentId: payment.id,
        version: String(invoice.version),
      });
      const response = await guardedFetch(`/api/invoices/${invoice.id}/payments?${query}`, {
        method: 'DELETE',
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Gagal menghapus pembayaran');
      await loadInvoice();
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Gagal menghapus pembayaran');
    } finally {
      setWorking(false);
    }
  };

  const pdfAction = async (mode: 'download' | 'print') => {
    if (!invoice) return;
    setWorking(true);
    setFeedback('');
    try {
      const pdf = await import('@/lib/invoice-pdf');
      if (mode === 'download') pdf.downloadInvoicePdf(invoice as SerializedInvoiceDetail);
      else pdf.printInvoicePdf(invoice as SerializedInvoiceDetail);
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Gagal membuat PDF');
    } finally {
      setWorking(false);
    }
  };

  const emailAction = async (kind: 'send' | 'reminders') => {
    if (!invoice) return;
    if (
      kind === 'reminders' &&
      !window.confirm(`Kirim pengingat pembayaran ke ${invoice.customerEmail}?`)
    ) {
      return;
    }
    setWorking(true);
    setFeedback('');
    try {
      const response = await fetch(`/api/invoices/${invoice.id}/${kind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(kind === 'reminders'
          ? { body: JSON.stringify({ idempotencyKey: crypto.randomUUID() }) }
          : {}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Gagal mengirim email');
      await loadInvoice();
      window.alert(
        data?.duplicate
          ? 'Email ini sudah pernah dikirim.'
          : kind === 'send'
            ? 'Invoice berhasil dikirim.'
            : 'Pengingat berhasil dikirim.'
      );
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Gagal mengirim email');
    } finally {
      setWorking(false);
    }
  };

  if (loading && !invoice) return <div className="empty-state">Memuat invoice…</div>;
  if (!invoice) return <div className="alert alert-danger">{feedback || 'Invoice tidak ditemukan'}</div>;

  const canPay = ['SENT', 'PARTIAL', 'OVERDUE'].includes(invoice.status);
  const canEmail = canPay && Boolean(invoice.customerEmail);

  return (
    <div>
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="page-title">{invoice.invoiceNumber}</h1>
            <span className="badge">{statusLabels[invoice.status] || invoice.status}</span>
          </div>
          <p className="page-subtitle">Terbit {displayDate(invoice.issueDate)} · Jatuh tempo {displayDate(invoice.dueDate)}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" type="button" disabled={working} onClick={() => void pdfAction('download')}><FileDown size={17} /> PDF</button>
          <button className="btn btn-secondary" type="button" disabled={working} onClick={() => void pdfAction('print')}><Printer size={17} /> Cetak</button>
          <button className="btn btn-secondary" type="button" disabled={working || !canEmail} title={!invoice.customerEmail ? 'Email pelanggan belum diisi' : !canPay ? 'Terbitkan invoice sebelum mengirim email' : undefined} onClick={() => void emailAction('send')}><Mail size={17} /> Email</button>
          <button className="btn btn-secondary" type="button" disabled={working || !canEmail} title={!invoice.customerEmail ? 'Email pelanggan belum diisi' : !canPay ? 'Pengingat hanya untuk invoice aktif' : undefined} onClick={() => void emailAction('reminders')}><Bell size={17} /> Pengingat</button>
          {invoice.status === 'DRAFT' && <Link className="btn btn-secondary" href={`/invoices/${invoice.id}/edit`}><Edit2 size={17} /> Edit</Link>}
          {invoice.status === 'DRAFT' && <button className="btn btn-primary" disabled={working} type="button" onClick={() => void action('issue')}><Send size={17} /> Terbitkan</button>}
          {invoice.status === 'DRAFT' && <button className="btn btn-secondary" disabled={working} type="button" onClick={() => void action('delete')}><Trash2 size={17} /> Hapus</button>}
          {!['CANCELED', 'PAID'].includes(invoice.status) && <button className="btn btn-secondary" disabled={working || Number(invoice.paidAmount) > 0} type="button" onClick={() => void action('cancel')}><Ban size={17} /> Batalkan</button>}
        </div>
      </div>

      {feedback && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{feedback}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, alignItems: 'start' }}>
        <div>
          <div className="glass-card-static" style={{ padding: 20, marginBottom: 16 }}>
            <h2 style={{ fontSize: '1rem', marginBottom: 12 }}>Ditagihkan kepada</h2>
            <div style={{ fontWeight: 700 }}>{invoice.customerName}</div>
            {invoice.customerEmail && <div>{invoice.customerEmail}</div>}
            {invoice.customerPhone && <div>{invoice.customerPhone}</div>}
            {invoice.customerAddress && <div style={{ whiteSpace: 'pre-wrap', color: 'var(--text-secondary)' }}>{invoice.customerAddress}</div>}
            {invoice.customerTaxId && <div style={{ marginTop: 6 }}>NPWP/NIK: {invoice.customerTaxId}</div>}
          </div>

          <div className="table-container glass-card-static" style={{ marginBottom: 16 }}>
            <table className="data-table" style={{ minWidth: 760 }}>
              <thead><tr><th>Item</th><th style={{ textAlign: 'right' }}>Jumlah</th><th style={{ textAlign: 'right' }}>Harga</th><th style={{ textAlign: 'right' }}>Diskon</th><th style={{ textAlign: 'right' }}>Pajak</th><th style={{ textAlign: 'right' }}>Total</th></tr></thead>
              <tbody>{invoice.items.map((item) => <tr key={item.id}><td><div style={{ fontWeight: 600 }}>{item.productName}</div>{item.productSku && <small>{item.productSku}</small>}{item.description && <div style={{ color: 'var(--text-secondary)', whiteSpace: 'normal' }}>{item.description}</div>}</td><td style={{ textAlign: 'right' }}>{Number(item.quantity)} {item.unit || ''}</td><td style={{ textAlign: 'right' }}>{formatCurrency(Number(item.unitPrice))}</td><td style={{ textAlign: 'right' }}>{formatCurrency(Number(item.discountAmount))}</td><td style={{ textAlign: 'right' }}>{Number(item.taxRate)}%</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(Number(item.lineTotal))}</td></tr>)}</tbody>
            </table>
          </div>

          {(invoice.notes || invoice.terms) && <div className="glass-card-static" style={{ padding: 20 }}>{invoice.notes && <div style={{ marginBottom: invoice.terms ? 14 : 0 }}><strong>Catatan</strong><div style={{ whiteSpace: 'pre-wrap' }}>{invoice.notes}</div></div>}{invoice.terms && <div><strong>Syarat pembayaran</strong><div style={{ whiteSpace: 'pre-wrap' }}>{invoice.terms}</div></div>}</div>}
        </div>

        <div>
          <div className="glass-card-static" style={{ padding: 20, marginBottom: 16 }}>
            {[['Subtotal', invoice.subtotal], ['Diskon', `-${invoice.discountAmount}`], ['Pajak', invoice.taxAmount], ['Dibayar', `-${invoice.paidAmount}`]].map(([label, value]) => <div key={label} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}><span style={{ color: 'var(--text-secondary)' }}>{label}</span><span>{formatCurrency(Number(value))}</span></div>)}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-color)', paddingTop: 12, fontWeight: 800, fontSize: '1.1rem' }}><span>Sisa</span><span>{formatCurrency(Number(invoice.balanceDue))}</span></div>
          </div>

          {canPay && <form className="glass-card-static" style={{ padding: 20, marginBottom: 16 }} onSubmit={createPayment}>
            <h2 style={{ fontSize: '1rem', marginBottom: 14 }}><CreditCard size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />Catat pembayaran</h2>
            <div className="form-group"><label className="form-label">Nominal</label><CurrencyInput required value={amount} onValueChange={setAmount} placeholder={String(Math.round(Number(invoice.balanceDue)))} /></div>
            <div className="form-group"><label className="form-label">Tanggal</label><input className="form-input" type="date" required value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></div>
            <div className="form-group"><label className="form-label">Rekening penerima</label><select className="form-input" required value={accountId} onChange={(event) => { setAccountId(event.target.value); setAllocationCategoryId(''); }}><option value="">Pilih rekening</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></div>
            {accountPockets.length > 0 && <div className="form-group"><label className="form-label">Kantong alokasi <span className="form-label-optional">opsional</span></label><select className="form-input" value={allocationCategoryId} onChange={(event) => setAllocationCategoryId(event.target.value)}><option value="">Ikuti aturan alokasi</option>{accountPockets.map((pocket) => <option value={pocket.id} key={pocket.id}>{pocket.name}</option>)}</select></div>}
            <div className="form-group"><label className="form-label">Metode</label><input className="form-input" maxLength={80} value={method} onChange={(event) => setMethod(event.target.value)} /></div>
            <div className="form-group"><label className="form-label">Referensi</label><input className="form-input" maxLength={191} value={reference} onChange={(event) => setReference(event.target.value)} /></div>
            <div className="form-group"><label className="form-label">Catatan</label><textarea className="form-input" rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} /></div>
            <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={working} type="submit">Simpan pembayaran</button>
          </form>}
        </div>
      </div>

      <div className="glass-card-static" style={{ padding: 20, marginTop: 16 }}>
        <h2 style={{ fontSize: '1rem', marginBottom: 14 }}>Riwayat pembayaran</h2>
        {invoice.paymentAllocations.length === 0 ? <div className="empty-state">Belum ada pembayaran.</div> : <div className="table-container"><table className="data-table" style={{ minWidth: 700 }}><thead><tr><th>Tanggal</th><th>Rekening / Kantong</th><th>Metode</th><th>Referensi</th><th style={{ textAlign: 'right' }}>Nominal</th><th /></tr></thead><tbody>{invoice.paymentAllocations.map(({ id: allocationId, payment }) => <tr key={allocationId}><td>{displayDate(payment.paymentDate)}</td><td>{payment.account.name}{payment.allocationCategory ? ` · ${payment.allocationCategory.name}` : ''}</td><td>{payment.method || '—'}</td><td>{payment.reference || '—'}</td><td style={{ textAlign: 'right', fontWeight: 700 }}>{formatCurrency(Number(payment.amount))}</td><td style={{ textAlign: 'right' }}><button type="button" className="btn-ghost" disabled={working} onClick={() => void deletePayment(payment)} title="Memerlukan konfirmasi akses sensitif"><Trash2 size={16} /></button></td></tr>)}</tbody></table></div>}
      </div>
    </div>
  );
}
