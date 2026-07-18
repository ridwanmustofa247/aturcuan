'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2, X } from 'lucide-react';
import CurrencyInput from '@/components/CurrencyInput';
import { formatCurrency } from '@/lib/utils';

type Customer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
};

const emptyCustomerForm = {
  name: '',
  email: '',
  phone: '',
  address: '',
  taxId: '',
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
  discountType: 'amount' | 'percent';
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
    discountType: 'amount',
    discountAmount: '',
    taxRate: '0',
  };
}

function itemDiscountValue(item: ItemForm) {
  const gross = Math.max(0, Number(item.quantity)) * Math.max(0, Number(item.unitPrice));
  const value = Math.max(0, Number(item.discountAmount));
  return item.discountType === 'percent'
    ? gross * (Math.min(100, value) / 100)
    : Math.min(gross, value);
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
      discountType: 'amount',
      discountAmount: String(Math.round(Number(item.discountAmount))),
      taxRate: String(Number(item.taxRate)),
    })) || [newItem()]
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerForm, setCustomerForm] = useState(emptyCustomerForm);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerError, setCustomerError] = useState('');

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
      const discount = itemDiscountValue(item);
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

  const openCustomerModal = () => {
    setCustomerForm(emptyCustomerForm);
    setCustomerError('');
    setCustomerModalOpen(true);
  };

  const submitCustomer = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingCustomer(true);
    setCustomerError('');
    try {
      const response = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...customerForm, isActive: true }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || 'Gagal menambah pelanggan');
      const created = data as Customer;
      setCustomers((current) =>
        [...current, created].sort((a, b) => a.name.localeCompare(b.name, 'id'))
      );
      setCustomerId(created.id);
      setCustomerModalOpen(false);
      setCustomerForm(emptyCustomerForm);
    } catch (reason) {
      setCustomerError(reason instanceof Error ? reason.message : 'Gagal menambah pelanggan');
    } finally {
      setSavingCustomer(false);
    }
  };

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
            discountAmount: String(itemDiscountValue(item)),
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
    <>
    <form onSubmit={submit}>
      {error && <div className="alert alert-danger" style={{ marginBottom: 16 }}>{error}</div>}
      <div className="glass-card-static" style={{ padding: 20, marginBottom: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
          <div className="form-group">
            <label className="form-label">Pelanggan</label>
            <select
              className="form-input"
              required
              value={customerId}
              onChange={(event) => {
                const value = event.target.value;
                if (value === '__add_customer__') {
                  openCustomerModal();
                  return;
                }
                setCustomerId(value);
              }}
            >
              <option value="">Pilih pelanggan</option>
              <option value="__add_customer__">+ Tambah pelanggan</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                  {customer.email ? ` · ${customer.email}` : ''}
                </option>
              ))}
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

      <div className="glass-card-static invoice-items-section">
        <div className="invoice-items-heading">
          <div>
            <h2>Item invoice</h2>
            <p>Tambahkan produk atau masukkan item secara manual.</p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => setItems((current) => [...current, newItem()])}>
            <Plus size={16} /> Tambah item
          </button>
        </div>
        <div className="invoice-items-list">
          {items.map((item, index) => {
            const gross = Math.max(0, Number(item.quantity)) * Math.max(0, Number(item.unitPrice));
            const lineTotal =
              Math.max(0, gross - itemDiscountValue(item)) *
              (1 + Math.max(0, Number(item.taxRate)) / 100);
            return (
              <div key={item.key} className="invoice-item-card">
                <div className="invoice-item-card-heading">
                  <span>Item {index + 1}</span>
                  <div className="invoice-item-total">
                    <small>Total item</small>
                    <strong>{formatCurrency(lineTotal)}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={items.length === 1}
                    onClick={() => setItems((current) => current.filter((candidate) => candidate.key !== item.key))}
                    aria-label={`Hapus item ${index + 1}`}
                    title="Hapus item"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
                <div className="invoice-item-content">
                  <div className="invoice-item-details">
                    <label className="form-label">Produk atau item</label>
                  <select className="form-input" value={item.productId} onChange={(event) => selectProduct(item, event.target.value)} aria-label={`Produk item ${index + 1}`}>
                    <option value="">Item manual</option>
                    {products.map((product) => <option key={product.id} value={product.id}>{product.sku ? `${product.sku} · ` : ''}{product.name}</option>)}
                  </select>
                    {!item.productId && <input className="form-input" required placeholder="Nama item" maxLength={160} value={item.productName} onChange={(event) => updateItem(item.key, { productName: event.target.value })} />}
                    <input className="form-input" placeholder="Deskripsi (opsional)" maxLength={1000} value={item.description} onChange={(event) => updateItem(item.key, { description: event.target.value })} />
                  </div>
                  <div className="invoice-item-values">
                    <div className="form-group">
                      <label className="form-label">Jumlah</label>
                      <input type="number" className="form-input" min="0.0001" step="0.0001" required value={item.quantity} onChange={(event) => updateItem(item.key, { quantity: event.target.value })} aria-label={`Jumlah item ${index + 1}`} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Satuan</label>
                      <input className="form-input" placeholder="Pcs" maxLength={40} value={item.unit} onChange={(event) => updateItem(item.key, { unit: event.target.value })} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Harga satuan</label>
                      <CurrencyInput required value={item.unitPrice} onValueChange={(value) => updateItem(item.key, { unitPrice: value })} placeholder="0" aria-label={`Harga item ${index + 1}`} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Diskon</label>
                      <div className="invoice-discount-control">
                        {item.discountType === 'amount' ? (
                          <CurrencyInput
                            value={item.discountAmount}
                            onValueChange={(value) => updateItem(item.key, { discountAmount: value })}
                            placeholder="0"
                            aria-label={`Diskon nominal item ${index + 1}`}
                          />
                        ) : (
                          <input
                            type="number"
                            className="form-input"
                            min="0"
                            max="100"
                            step="0.01"
                            value={item.discountAmount}
                            onChange={(event) => updateItem(item.key, { discountAmount: event.target.value })}
                            placeholder="0"
                            aria-label={`Diskon persentase item ${index + 1}`}
                          />
                        )}
                        <select
                          className="form-input"
                          value={item.discountType}
                          onChange={(event) =>
                            updateItem(item.key, {
                              discountType: event.target.value as ItemForm['discountType'],
                              discountAmount: '',
                            })
                          }
                          aria-label={`Tipe diskon item ${index + 1}`}
                        >
                          <option value="amount">Rp</option>
                          <option value="percent">%</option>
                        </select>
                      </div>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Pajak (%)</label>
                      <input type="number" className="form-input" min="0" max="100" step="0.0001" value={item.taxRate} onChange={(event) => updateItem(item.key, { taxRate: event.target.value })} aria-label={`Pajak item ${index + 1}`} />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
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

    {customerModalOpen && (
      <div className="modal-overlay" onClick={() => !savingCustomer && setCustomerModalOpen(false)}>
        <div
          className="modal-content"
          style={{ maxWidth: 560 }}
          onClick={(event) => event.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="invoice-customer-modal-title"
        >
          <div className="modal-header">
            <h2 id="invoice-customer-modal-title">Tambah Pelanggan</h2>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setCustomerModalOpen(false)}
              disabled={savingCustomer}
              aria-label="Tutup"
            >
              <X size={18} />
            </button>
          </div>
          <form onSubmit={submitCustomer}>
            <div className="modal-body">
              {customerError && (
                <div className="alert alert-danger" style={{ marginBottom: 14 }}>
                  {customerError}
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Nama pelanggan</label>
                <input
                  className="form-input"
                  required
                  minLength={2}
                  maxLength={120}
                  autoFocus
                  value={customerForm.name}
                  onChange={(event) => setCustomerForm({ ...customerForm, name: event.target.value })}
                />
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: 12,
                }}
              >
                <div className="form-group">
                  <label className="form-label">
                    Email <span className="form-label-optional">opsional</span>
                  </label>
                  <input
                    type="email"
                    className="form-input"
                    maxLength={191}
                    value={customerForm.email}
                    onChange={(event) => setCustomerForm({ ...customerForm, email: event.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Telepon <span className="form-label-optional">opsional</span>
                  </label>
                  <input
                    type="tel"
                    className="form-input"
                    maxLength={40}
                    value={customerForm.phone}
                    onChange={(event) => setCustomerForm({ ...customerForm, phone: event.target.value })}
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">
                  Alamat <span className="form-label-optional">opsional</span>
                </label>
                <textarea
                  className="form-input"
                  rows={3}
                  maxLength={500}
                  value={customerForm.address}
                  onChange={(event) => setCustomerForm({ ...customerForm, address: event.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">
                  NPWP/NIK <span className="form-label-optional">opsional</span>
                </label>
                <input
                  className="form-input"
                  maxLength={80}
                  value={customerForm.taxId}
                  onChange={(event) => setCustomerForm({ ...customerForm, taxId: event.target.value })}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCustomerModalOpen(false)}
                disabled={savingCustomer}
              >
                Batal
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingCustomer}>
                <Save size={16} /> {savingCustomer ? 'Menyimpan…' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}
    </>
  );
}
