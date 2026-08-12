'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle,
  History,
  Package,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import ModalErrorAlert from '@/components/ModalErrorAlert';

type Product = {
  id: string;
  sku: string | null;
  name: string;
  unit: string | null;
  trackStock: boolean;
  stockQty: string;
  lowStockThreshold: string | null;
  isActive: boolean;
};

type Movement = {
  id: string;
  type: string;
  quantity: string;
  balanceAfter: string;
  note: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;
  product?: { id: string; name: string; sku: string | null; unit: string | null };
};

type AdjustType = 'IN' | 'OUT' | 'ADJUST';

const TYPE_LABELS: Record<string, string> = {
  IN: 'Masuk',
  OUT: 'Keluar',
  ADJUST: 'Sesuaikan',
  SALE: 'Penjualan',
  SALE_REVERSAL: 'Batal jual',
};

function formatQty(value: string | number | null | undefined, unit?: string | null) {
  const num = Number(value ?? 0);
  const text = Number.isFinite(num)
    ? num.toLocaleString('id-ID', { maximumFractionDigits: 4 })
    : String(value ?? '0');
  return unit ? `${text} ${unit}` : text;
}

function isLowStock(product: Product) {
  if (!product.trackStock || product.lowStockThreshold == null || product.lowStockThreshold === '') {
    return false;
  }
  return Number(product.stockQty) <= Number(product.lowStockThreshold);
}

export default function InventoryView() {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [adjustType, setAdjustType] = useState<AdjustType>('IN');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustError, setAdjustError] = useState('');
  const [saving, setSaving] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ active: 'true', trackStock: 'true' });
      if (search.trim()) params.set('search', search.trim());
      const res = await fetch(`/api/products?${params}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal memuat inventori');
      setProducts(data?.products || []);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Gagal memuat inventori',
      });
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadProducts(), 250);
    return () => window.clearTimeout(timer);
  }, [loadProducts]);

  const openAdjust = (product: Product, type: AdjustType = 'IN') => {
    setFeedback(null);
    setAdjustError('');
    setAdjustProduct(product);
    setAdjustType(type);
    setAdjustQty(type === 'ADJUST' ? String(Number(product.stockQty) || 0) : '');
    setAdjustNote('');
    setAdjustOpen(true);
  };

  const closeAdjust = () => {
    setAdjustOpen(false);
    setAdjustError('');
  };

  const submitAdjust = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adjustProduct) return;
    setSaving(true);
    setAdjustError('');
    try {
      const res = await fetch('/api/inventory/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId: adjustProduct.id,
          type: adjustType,
          quantity: adjustQty,
          note: adjustNote || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal menyesuaikan stok');
      closeAdjust();
      setFeedback({ type: 'success', message: 'Stok berhasil diperbarui' });
      await loadProducts();
    } catch (error) {
      setAdjustError(error instanceof Error ? error.message : 'Gagal menyesuaikan stok');
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async (product: Product) => {
    setFeedback(null);
    setHistoryError('');
    setHistoryProduct(product);
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/inventory/movements?productId=${product.id}&limit=50`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal memuat riwayat');
      setMovements(data?.movements || []);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Gagal memuat riwayat');
      setMovements([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const closeHistory = () => {
    setHistoryOpen(false);
    setHistoryError('');
  };

  const visible = lowOnly ? products.filter(isLowStock) : products;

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
            placeholder="Cari SKU atau nama produk…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.9rem',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={lowOnly}
            onChange={(event) => setLowOnly(event.target.checked)}
          />
          Stok rendah saja
        </label>
      </div>

      <div className="table-container glass-card-static">
        {loading ? (
          <div className="empty-state">Memuat inventori…</div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <Package size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
            <div>
              {products.length === 0
                ? 'Belum ada produk yang melacak stok. Aktifkan “Lacak stok” di tab Produk & Jasa.'
                : 'Tidak ada produk dengan stok rendah.'}
            </div>
          </div>
        ) : (
          <table className="data-table" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th>SKU</th>
                <th>Produk</th>
                <th style={{ textAlign: 'right' }}>Stok</th>
                <th style={{ textAlign: 'right' }}>Ambang rendah</th>
                <th>Status</th>
                <th style={{ textAlign: 'center' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((product) => {
                const low = isLowStock(product);
                return (
                  <tr key={product.id}>
                    <td style={{ fontWeight: 600 }}>{product.sku || '—'}</td>
                    <td style={{ fontWeight: 600 }}>{product.name}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>
                      {formatQty(product.stockQty, product.unit)}
                    </td>
                    <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>
                      {product.lowStockThreshold != null && product.lowStockThreshold !== ''
                        ? formatQty(product.lowStockThreshold, product.unit)
                        : '—'}
                    </td>
                    <td>
                      {low ? (
                        <span className="badge" style={{ background: 'rgba(244,63,94,0.12)', color: 'var(--rose)' }}>
                          Stok rendah
                        </span>
                      ) : (
                        <span className="badge badge-emerald">Aman</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn-ghost"
                        title="Stok masuk"
                        aria-label={`Stok masuk ${product.name}`}
                        onClick={() => openAdjust(product, 'IN')}
                      >
                        <ArrowDownLeft size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        title="Stok keluar"
                        aria-label={`Stok keluar ${product.name}`}
                        onClick={() => openAdjust(product, 'OUT')}
                      >
                        <ArrowUpRight size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        title="Sesuaikan stok"
                        aria-label={`Sesuaikan stok ${product.name}`}
                        onClick={() => openAdjust(product, 'ADJUST')}
                      >
                        <SlidersHorizontal size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        title="Riwayat"
                        aria-label={`Riwayat stok ${product.name}`}
                        onClick={() => void openHistory(product)}
                      >
                        <History size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {adjustOpen && adjustProduct && (
        <div className="modal-overlay" onClick={closeAdjust}>
          <div
            className="modal-content"
            style={{ maxWidth: 440 }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="stock-adjust-title"
          >
            <div className="modal-header">
              <h2 id="stock-adjust-title">
                {adjustType === 'IN'
                  ? 'Stok masuk'
                  : adjustType === 'OUT'
                    ? 'Stok keluar'
                    : 'Sesuaikan stok'}
              </h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={closeAdjust}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={submitAdjust}>
              <div className="modal-body">
                <ModalErrorAlert error={adjustError} />
                <p style={{ marginBottom: 12, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                  {adjustProduct.name} — stok saat ini{' '}
                  <strong>{formatQty(adjustProduct.stockQty, adjustProduct.unit)}</strong>
                </p>
                <div className="form-group">
                  <label className="form-label">Jenis</label>
                  <select
                    className="form-input"
                    value={adjustType}
                    onChange={(event) => setAdjustType(event.target.value as AdjustType)}
                  >
                    <option value="IN">Masuk (+)</option>
                    <option value="OUT">Keluar (−)</option>
                    <option value="ADJUST">Set ke jumlah tertentu</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">
                    {adjustType === 'ADJUST' ? 'Stok baru' : 'Jumlah'}
                  </label>
                  <input
                    type="number"
                    className="form-input"
                    required
                    min={0}
                    step="any"
                    value={adjustQty}
                    onChange={(event) => setAdjustQty(event.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Catatan <span className="form-label-optional">opsional</span>
                  </label>
                  <input
                    className="form-input"
                    maxLength={500}
                    value={adjustNote}
                    onChange={(event) => setAdjustNote(event.target.value)}
                    placeholder="Contoh: pembelian supplier"
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closeAdjust}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan…' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyOpen && historyProduct && (
        <div className="modal-overlay" onClick={closeHistory}>
          <div
            className="modal-content"
            style={{ maxWidth: 640 }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="stock-history-title"
          >
            <div className="modal-header">
              <h2 id="stock-history-title">Riwayat — {historyProduct.name}</h2>
              <button
                type="button"
                className="btn-ghost"
                onClick={closeHistory}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <ModalErrorAlert error={historyError} />
              {historyLoading ? (
                <div className="empty-state">Memuat riwayat…</div>
              ) : historyError ? null : movements.length === 0 ? (
                <div className="empty-state">Belum ada gerakan stok.</div>
              ) : (
                <table className="data-table" style={{ minWidth: 520 }}>
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>Jenis</th>
                      <th style={{ textAlign: 'right' }}>Qty</th>
                      <th style={{ textAlign: 'right' }}>Saldo</th>
                      <th>Catatan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((m) => (
                      <tr key={m.id}>
                        <td>{formatDate(m.createdAt)}</td>
                        <td>{TYPE_LABELS[m.type] || m.type}</td>
                        <td style={{ textAlign: 'right' }}>
                          {formatQty(m.quantity, historyProduct.unit)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>
                          {formatQty(m.balanceAfter, historyProduct.unit)}
                        </td>
                        <td style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                          {m.note || (m.referenceType === 'invoice' ? `Invoice ${m.referenceId?.slice(0, 8)}…` : '—')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
