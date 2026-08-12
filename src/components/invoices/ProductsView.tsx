'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle,
  Edit2,
  Plus,
  Save,
  Search,
  X,
} from 'lucide-react';
import CurrencyInput from '@/components/CurrencyInput';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import ModalErrorAlert from '@/components/ModalErrorAlert';
import { formatCurrency } from '@/lib/utils';

type Product = {
  id: string;
  sku: string | null;
  name: string;
  description: string | null;
  unit: string | null;
  unitPrice: string;
  taxRate: string;
  isActive: boolean;
  trackStock?: boolean;
  stockQty?: string;
  lowStockThreshold?: string | null;
};

type StatusFilter = 'all' | 'true' | 'false';

const emptyForm = {
  id: '',
  sku: '',
  name: '',
  description: '',
  unit: '',
  unitPrice: '',
  taxRate: '0',
  isActive: true,
  trackStock: false,
  stockQty: '0',
  lowStockThreshold: '',
};

export default function ProductsView() {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (active !== 'all') params.set('active', active);
      const res = await fetch(`/api/products?${params}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal memuat produk');
      setProducts(data?.products || []);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Gagal memuat produk',
      });
    } finally {
      setLoading(false);
    }
  }, [active, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadProducts(), 250);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  const openCreate = () => {
    setFeedback(null);
    setModalError('');
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (product: Product) => {
    setFeedback(null);
    setModalError('');
    setForm({
      id: product.id,
      sku: product.sku || '',
      name: product.name,
      description: product.description || '',
      unit: product.unit || '',
      unitPrice: String(Math.round(Number(product.unitPrice) || 0)),
      taxRate: String(Number(product.taxRate) || 0),
      isActive: product.isActive,
      trackStock: Boolean(product.trackStock),
      stockQty: String(Number(product.stockQty) || 0),
      lowStockThreshold:
        product.lowStockThreshold != null && product.lowStockThreshold !== ''
          ? String(Number(product.lowStockThreshold))
          : '',
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setModalError('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setModalError('');
    try {
      const editing = Boolean(form.id);
      const res = await fetch(editing ? `/api/products/${form.id}` : '/api/products', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          unitPrice: form.unitPrice || '0',
          taxRate: form.taxRate || '0',
          trackStock: form.trackStock,
          stockQty: form.trackStock ? form.stockQty || '0' : '0',
          lowStockThreshold: form.trackStock
            ? form.lowStockThreshold === ''
              ? null
              : form.lowStockThreshold
            : null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal menyimpan produk');
      closeModal();
      setFeedback({
        type: 'success',
        message: editing ? 'Produk berhasil diperbarui' : 'Produk berhasil ditambahkan',
      });
      await loadProducts();
    } catch (error) {
      setModalError(error instanceof Error ? error.message : 'Gagal menyimpan produk');
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (product: Product) => {
    if (!window.confirm(`Nonaktifkan produk "${product.name}"?`)) return;
    try {
      const res = await fetch(`/api/products/${product.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal menonaktifkan produk');
      setFeedback({
        type: 'success',
        message: data?.message || 'Produk berhasil dinonaktifkan',
      });
      await loadProducts();
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Gagal menonaktifkan produk',
      });
    }
  };

  return (
    <div>
      {feedback && (
        <div
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-danger'}`}
          style={{ marginBottom: 16 }}
        >
          {feedback.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
          <span>{feedback.message}</span>
          <button
            type="button"
            className="btn-ghost"
            style={{ marginLeft: 'auto' }}
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="filter-bar" style={{ flexWrap: 'wrap' }}>
        <div className="search-wrapper">
          <Search size={18} />
          <input
            className="search-input"
            placeholder="Cari SKU, nama, atau deskripsi..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <select
          className="form-input"
          style={{ width: 'auto', minWidth: 150 }}
          value={active}
          onChange={(event) => setActive(event.target.value as StatusFilter)}
          aria-label="Filter status produk"
        >
          <option value="all">Semua status</option>
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </select>
        <DashboardHeaderActions>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={18} />{' '}
            <span className="dashboard-header-action-label" data-mobile-label="Tambah">
              Tambah Produk
            </span>
          </button>
        </DashboardHeaderActions>
      </div>

      <div className="table-container glass-card-static">
        {loading ? (
          <div className="empty-state">Memuat produk…</div>
        ) : products.length === 0 ? (
          <div className="empty-state">
            {search || active !== 'all'
              ? 'Tidak ada produk yang sesuai filter.'
              : 'Belum ada produk. Tambahkan produk atau jasa pertama Anda.'}
          </div>
        ) : (
          <table className="data-table" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Produk / Jasa</th>
                <th>Satuan</th>
                <th style={{ textAlign: 'right' }}>Harga</th>
                <th style={{ textAlign: 'right' }}>Pajak</th>
                <th style={{ textAlign: 'right' }}>Stok</th>
                <th>Status</th>
                <th style={{ textAlign: 'center' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <td style={{ fontWeight: 600 }}>{product.sku || '—'}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{product.name}</div>
                    {product.description && (
                      <div
                        style={{
                          color: 'var(--text-secondary)',
                          fontSize: '0.78rem',
                          maxWidth: 320,
                          whiteSpace: 'normal',
                        }}
                      >
                        {product.description}
                      </div>
                    )}
                  </td>
                  <td>{product.unit || '—'}</td>
                  <td className="currency" style={{ textAlign: 'right' }}>
                    {formatCurrency(Number(product.unitPrice))}
                  </td>
                  <td style={{ textAlign: 'right' }}>{Number(product.taxRate)}%</td>
                  <td style={{ textAlign: 'right' }}>
                    {product.trackStock
                      ? Number(product.stockQty || 0).toLocaleString('id-ID', {
                          maximumFractionDigits: 4,
                        })
                      : '—'}
                  </td>
                  <td>
                    <span className={`badge ${product.isActive ? 'badge-emerald' : ''}`}>
                      {product.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => openEdit(product)}
                      title="Edit produk"
                      aria-label={`Edit ${product.name}`}
                    >
                      <Edit2 size={16} />
                    </button>
                    {product.isActive && (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: 'var(--rose)' }}
                        onClick={() => deactivate(product)}
                        title="Nonaktifkan produk"
                        aria-label={`Nonaktifkan ${product.name}`}
                      >
                        <Archive size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={closeModal}>
          <div
            className="modal-content"
            style={{ maxWidth: 620 }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-modal-title"
          >
            <div className="modal-header">
              <h2 id="product-modal-title">{form.id ? 'Edit Produk' : 'Tambah Produk'}</h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={closeModal}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submit}>
              <div className="modal-body">
                <ModalErrorAlert error={modalError} />
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 12,
                  }}
                >
                  <div className="form-group">
                    <label className="form-label">
                      SKU <span className="form-label-optional">opsional</span>
                    </label>
                    <input
                      className="form-input"
                      maxLength={80}
                      value={form.sku}
                      onChange={(event) => setForm({ ...form, sku: event.target.value })}
                      placeholder="Contoh: PRD-001"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Nama produk / jasa</label>
                    <input
                      className="form-input"
                      required
                      minLength={2}
                      maxLength={160}
                      value={form.name}
                      onChange={(event) => setForm({ ...form, name: event.target.value })}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Deskripsi <span className="form-label-optional">opsional</span>
                  </label>
                  <textarea
                    className="form-input"
                    rows={3}
                    maxLength={1000}
                    value={form.description}
                    onChange={(event) => setForm({ ...form, description: event.target.value })}
                  />
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                    gap: 12,
                  }}
                >
                  <div className="form-group">
                    <label className="form-label">
                      Satuan <span className="form-label-optional">opsional</span>
                    </label>
                    <input
                      className="form-input"
                      maxLength={40}
                      value={form.unit}
                      onChange={(event) => setForm({ ...form, unit: event.target.value })}
                      placeholder="pcs, jam, paket"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Harga satuan</label>
                    <CurrencyInput
                      required
                      value={form.unitPrice}
                      onValueChange={(value) => setForm({ ...form, unitPrice: value })}
                      placeholder="0"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Pajak (%)</label>
                    <input
                      type="number"
                      className="form-input"
                      min={0}
                      max={100}
                      step="0.0001"
                      required
                      value={form.taxRate}
                      onChange={(event) => setForm({ ...form, taxRate: event.target.value })}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select
                    className="form-input"
                    value={form.isActive ? 'true' : 'false'}
                    onChange={(event) =>
                      setForm({ ...form, isActive: event.target.value === 'true' })
                    }
                  >
                    <option value="true">Aktif</option>
                    <option value="false">Nonaktif</option>
                  </select>
                </div>
                <div className="form-group">
                  <label
                    className="form-label"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    <input
                      type="checkbox"
                      checked={form.trackStock}
                      onChange={(event) =>
                        setForm({ ...form, trackStock: event.target.checked })
                      }
                    />
                    Lacak stok inventori
                  </label>
                  <p
                    style={{
                      margin: '6px 0 0',
                      fontSize: '0.8rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Stok otomatis berkurang saat invoice diterbitkan.
                  </p>
                </div>
                {form.trackStock && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                      gap: 12,
                    }}
                  >
                    <div className="form-group">
                      <label className="form-label">
                        {form.id ? 'Stok saat ini' : 'Stok awal'}
                      </label>
                      <input
                        type="number"
                        className="form-input"
                        min={0}
                        step="any"
                        value={form.stockQty}
                        onChange={(event) => setForm({ ...form, stockQty: event.target.value })}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">
                        Ambang stok rendah <span className="form-label-optional">opsional</span>
                      </label>
                      <input
                        type="number"
                        className="form-input"
                        min={0}
                        step="any"
                        value={form.lowStockThreshold}
                        onChange={(event) =>
                          setForm({ ...form, lowStockThreshold: event.target.value })
                        }
                        placeholder="Contoh: 5"
                      />
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closeModal}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  <Save size={16} /> {saving ? 'Menyimpan…' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
