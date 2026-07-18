'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import CurrencyInput from '@/components/CurrencyInput';
import { formatCurrency } from '@/lib/utils';

type Customer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
};

type Product = {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  unit: string | null;
  unitPrice: string;
  taxRate: string;
};

type ItemForm = {
  key: string;
  productId: string;
  productName: string;
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  discountAmount: string;
  taxRate: string;
};

export type EditableInvoice = {
  id: string;
  version: number;
  customerId: string | null;
  issueDate: string;
  dueDate: string;
  discountAmount: string;
  notes: string | null;
  terms: string | null;
  items: Array<{
    id: string;
    productId: string | null;
    productName: string;
    description: string | null;
    unit: string | null;
    quantity: string;
    unitPrice: string;
    discountAmount: string;
    taxRate: string;
  }>;
};

function dateKey(value: Date) {
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 10);
}

function newItem(): ItemForm {
  return {
    key: crypto.randomUUID(),
    productId: '',
    productName: '',
    description: '',
    unit: '',
    quantity: '1',
    unitPrice: '',
    discountAmount: '',
    taxRate: '0',
  };
}

export default function InvoiceEditor({ invoice }: { invoice?: EditableInvoice }) {
  const router = useRouter();
  const [defaultDates] = useState(() => {
    const today = new Date();
    return {
      issueDate: dateKey(today),
      dueDate: dateKey(new Date(today.getTime() + 14 * 86_400_000)),
    };
  });
  const initialItemDiscount = invoice?.items.reduce(
    (sum, item) => sum + Number(item.discountAmount),
    0
  );
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customerId, setCustomerId] = useState(invoice?.customerId || '');
  const [issueDate, setIssueDate] = useState(
    invoice?.issueDate.slice(0, 10) || defaultDates.issueDate
  );
  const [dueDate, setDueDate] = useState(
    invoice?.dueDate.slice(0, 10) || defaultDates.dueDate
  );
  const [invoiceDiscount, setInvoiceDiscount] = useState(
    invoice
      ? String(Math.max(0, Number(invoice.discountAmount) - (initialItemDiscount || 0)))
      : ''
  );
  const [notes, setNotes] = useState(invoice?.notes || '');
  const [terms, setTerms] = useState(invoice?.terms || '');
  const [items, setItems] = useState<ItemForm[]>(
    invoice?.items.map((item) => ({
      key: item.id,
      productId: item.productId || '',
      productName: item.productName,
      description: item.description || '',
      unit: item.unit || '',
      quantity: String(Number(item.quantity)),
      unitPrice: String(Math.round(Number(item.unitPrice))),
      discountAmount: String(Math.round(Number(item.discountAmount))),
      taxRate: String(Number(item.taxRate)),
    })) || [newItem()]
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    void Promise.all([
      fetch('/api/customers?active=true').then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || 'Gagal memuat pelanggan');
        setCustomers(data.customers || []);
      }),
      fetch('/api/products?active=true').then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || 'Gagal memuat produk');
        setProducts(data.products || []);
      }),
    ]).catch((reason) => setError(reason instanceof Error ? reason.message : 'Gagal memuat data'));
  }, []);

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDiscount = 0;
    let tax = 0;
    for (const item of items) {
      const gross = Math.max(0, Number(item.quantity)) * Math.max(0, Number(item.unitPrice));
      const discount = Math.min(gross, Math.max(0, Number(item.discountAmount)));
      subtotal += gross;
      itemDiscount += discount;
      tax += (gross - discount) * (Math.max(0, Number(item.taxRate)) / 100);
    }
    const additional = Math.max(0, Number(invoiceDiscount));
    return {
      subtotal,
      discount: itemDiscount + additional,
      tax,
      total: Math.max(0, subtotal - itemDiscount + tax - additional),
    };
  }, [invoiceDiscount, items]);

  const updateItem = (key: string, patch: Partial<ItemForm>) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const selectProduct = (item: ItemForm, productId: string) => {
    const product = products.find((candidate) => candidate.id === productId);
    if (!product) {
      updateItem(item.key, { productId: '', productName: '' });
      return;
    }
    updateItem(item.key, {
      productId: product.id,
      productName: product.name,
      description: product.description || '',
      unit: product.unit || '',
      unitPrice: String(Math.round(Number(product.unitPrice))),
      taxRate: String(Number(product.taxRate)),
    });
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await fetch(invoice ? `/api/invoices/${invoice.id}` : '/api/invoices', {
        method: invoice ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(invoice ? { version: invoice.version } : {}),
          customerId,
          issueDate,
          dueDate,
          discountAmount: invoiceDiscount || '0',
          notes,
          terms,
          items: items.map((item) => ({
            productId: item.productId,
            productName: item.productName,
            description: item.description,
            unit: item.unit,
            quantity: item.quantity,
            unitPrice: item.unitPrice || '0',
            discountAmount: item.discountAmount || '0',
            taxRate: item.taxRate || '0',
          })),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Gagal menyimpan invoice');
      router.push(`/invoices/${data.id}`);
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Gagal menyimpan invoice');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit}>
      {error && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{error}</div>}
      <div className="glass-card-static" style={{ padding: 20, marginBottom: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
          <div className="form-group">
            <label className="form-label">Pelanggan</label>
            <select className="form-input" required value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
              <option value="">Pilih pelanggan</option>
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}{customer.email ? ` · ${customer.email}` : ''}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Tanggal terbit</label>
            <input type="date" className="form-input" required value={issueDate} onChange={(event) => setIssueDate(event.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Jatuh tempo</label>
            <input type="date" className="form-input" required min={issueDate} value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </div>
        </div>
      </div>

      <div className="glass-card-static" style={{ padding: 20, marginBottom: 16, overflowX: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
          <h2 style={{ fontSize: '1rem' }}>Item invoice</h2>
          <button type="button" className="btn btn-secondary" onClick={() => setItems((current) => [...current, newItem()])}><Plus size={16} /> Tambah item</button>
        </div>
        <div style={{ minWidth: 860 }}>
          {items.map((item, index) => (
            <div key={item.key} style={{ display: 'grid', gridTemplateColumns: '2fr .65fr 1fr 1fr .75fr 42px', gap: 10, padding: '12px 0', borderTop: index ? '1px solid var(--border-color)' : undefined }}>
              <div>
                <select className="form-input" value={item.productId} onChange={(event) => selectProduct(item, event.target.value)}>
                  <option value="">Item manual</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.sku ? `${product.sku} · ` : ''}{product.name}</option>)}
                </select>
                {!item.productId && <input className="form-input" style={{ marginTop: 8 }} required placeholder="Nama item" maxLength={160} value={item.productName} onChange={(event) => updateItem(item.key, { productName: event.target.value })} />}
                <input className="form-input" style={{ marginTop: 8 }} placeholder="Deskripsi (opsional)" maxLength={1000} value={item.description} onChange={(event) => updateItem(item.key, { description: event.target.value })} />
              </div>
              <div>
                <input type="number" className="form-input" min="0.0001" step="0.0001" required value={item.quantity} onChange={(event) => updateItem(item.key, { quantity: event.target.value })} aria-label={`Jumlah item ${index + 1}`} />
                <input className="form-input" style={{ marginTop: 8 }} placeholder="Satuan" maxLength={40} value={item.unit} onChange={(event) => updateItem(item.key, { unit: event.target.value })} />
              </div>
              <CurrencyInput required value={item.unitPrice} onValueChange={(value) => updateItem(item.key, { unitPrice: value })} placeholder="Harga" aria-label={`Harga item ${index + 1}`} />
              <CurrencyInput value={item.discountAmount} onValueChange={(value) => updateItem(item.key, { discountAmount: value })} placeholder="Diskon" aria-label={`Diskon item ${index + 1}`} />
              <input type="number" className="form-input" min="0" max="100" step="0.0001" value={item.taxRate} onChange={(event) => updateItem(item.key, { taxRate: event.target.value })} aria-label={`Pajak item ${index + 1}`} />
              <button type="button" className="btn-ghost" disabled={items.length === 1} onClick={() => setItems((current) => current.filter((candidate) => candidate.key !== item.key))} aria-label={`Hapus item ${index + 1}`}><Trash2 size={17} /></button>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <div className="glass-card-static" style={{ padding: 20 }}>
          <div className="form-group"><label className="form-label">Catatan</label><textarea className="form-input" rows={4} maxLength={2000} value={notes} onChange={(event) => setNotes(event.target.value)} /></div>
          <div className="form-group"><label className="form-label">Syarat pembayaran</label><textarea className="form-input" rows={4} maxLength={2000} value={terms} onChange={(event) => setTerms(event.target.value)} /></div>
        </div>
        <div className="glass-card-static" style={{ padding: 20 }}>
          <div className="form-group"><label className="form-label">Diskon invoice</label><CurrencyInput value={invoiceDiscount} onValueChange={setInvoiceDiscount} placeholder="0" /></div>
          {[['Subtotal', totals.subtotal], ['Diskon', -totals.discount], ['Pajak', totals.tax]].map(([label, amount]) => <div key={String(label)} style={{ display: 'flex', justifyContent: 'space-between', margin: '10px 0', color: 'var(--text-secondary)' }}><span>{label}</span><span>{formatCurrency(Number(amount))}</span></div>)}
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 12, borderTop: '1px solid var(--border-color)', fontSize: '1.15rem', fontWeight: 700 }}><span>Total</span><span>{formatCurrency(totals.total)}</span></div>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
        <Link href={invoice ? `/invoices/${invoice.id}` : '/invoices'} className="btn btn-secondary">Batal</Link>
        <button type="submit" className="btn btn-primary" disabled={saving}><Save size={17} /> {saving ? 'Menyimpan…' : 'Simpan draft'}</button>
      </div>
    </form>
  );
}
