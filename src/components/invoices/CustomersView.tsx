'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Edit2,
  Plus,
  Save,
  Search,
  UserRoundX,
  X,
} from 'lucide-react';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';
import ModalErrorAlert from '@/components/ModalErrorAlert';

type Customer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxId: string | null;
  isActive: boolean;
};

type StatusFilter = 'all' | 'true' | 'false';

const emptyForm = {
  id: '',
  name: '',
  email: '',
  phone: '',
  address: '',
  taxId: '',
  isActive: true,
};

export default function CustomersView() {
  const [customers, setCustomers] = useState<Customer[]>([]);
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

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (active !== 'all') params.set('active', active);
      const res = await fetch(`/api/customers?${params}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal memuat pelanggan');
      setCustomers(data?.customers || []);
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Gagal memuat pelanggan',
      });
    } finally {
      setLoading(false);
    }
  }, [active, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCustomers(), 250);
    return () => window.clearTimeout(timer);
  }, [loadCustomers]);

  const openCreate = () => {
    setFeedback(null);
    setModalError('');
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setFeedback(null);
    setModalError('');
    setForm({
      id: customer.id,
      name: customer.name,
      email: customer.email || '',
      phone: customer.phone || '',
      address: customer.address || '',
      taxId: customer.taxId || '',
      isActive: customer.isActive,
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
      const res = await fetch(editing ? `/api/customers/${form.id}` : '/api/customers', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal menyimpan pelanggan');
      closeModal();
      setFeedback({
        type: 'success',
        message: editing ? 'Pelanggan berhasil diperbarui' : 'Pelanggan berhasil ditambahkan',
      });
      await loadCustomers();
    } catch (error) {
      setModalError(error instanceof Error ? error.message : 'Gagal menyimpan pelanggan');
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (customer: Customer) => {
    if (!window.confirm(`Nonaktifkan pelanggan "${customer.name}"?`)) return;
    try {
      const res = await fetch(`/api/customers/${customer.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Gagal menonaktifkan pelanggan');
      setFeedback({
        type: 'success',
        message: data?.message || 'Pelanggan berhasil dinonaktifkan',
      });
      await loadCustomers();
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Gagal menonaktifkan pelanggan',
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
            placeholder="Cari nama, email, telepon, atau NPWP/NIK..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <select
          className="form-input"
          style={{ width: 'auto', minWidth: 150 }}
          value={active}
          onChange={(event) => setActive(event.target.value as StatusFilter)}
          aria-label="Filter status pelanggan"
        >
          <option value="all">Semua status</option>
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </select>
        <DashboardHeaderActions>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={18} />{' '}
            <span className="dashboard-header-action-label" data-mobile-label="Tambah">
              Tambah Pelanggan
            </span>
          </button>
        </DashboardHeaderActions>
      </div>

      <div className="table-container glass-card-static">
        {loading ? (
          <div className="empty-state">Memuat pelanggan…</div>
        ) : customers.length === 0 ? (
          <div className="empty-state">
            {search || active !== 'all'
              ? 'Tidak ada pelanggan yang sesuai filter.'
              : 'Belum ada pelanggan. Tambahkan pelanggan pertama Anda.'}
          </div>
        ) : (
          <table className="data-table" style={{ minWidth: 780 }}>
            <thead>
              <tr>
                <th>Nama</th>
                <th>Kontak</th>
                <th>Alamat</th>
                <th>NPWP/NIK</th>
                <th>Status</th>
                <th style={{ textAlign: 'center' }}>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id}>
                  <td style={{ fontWeight: 600 }}>{customer.name}</td>
                  <td>
                    <div>{customer.email || '—'}</div>
                    {customer.phone && (
                      <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                        {customer.phone}
                      </div>
                    )}
                  </td>
                  <td style={{ maxWidth: 260, whiteSpace: 'normal' }}>{customer.address || '—'}</td>
                  <td>{customer.taxId || '—'}</td>
                  <td>
                    <span className={`badge ${customer.isActive ? 'badge-emerald' : ''}`}>
                      {customer.isActive ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => openEdit(customer)}
                      title="Edit pelanggan"
                      aria-label={`Edit ${customer.name}`}
                    >
                      <Edit2 size={16} />
                    </button>
                    {customer.isActive && (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ color: 'var(--rose)' }}
                        onClick={() => deactivate(customer)}
                        title="Nonaktifkan pelanggan"
                        aria-label={`Nonaktifkan ${customer.name}`}
                      >
                        <UserRoundX size={16} />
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
            style={{ maxWidth: 600 }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-modal-title"
          >
            <div className="modal-header">
              <h2 id="customer-modal-title">
                {form.id ? 'Edit Pelanggan' : 'Tambah Pelanggan'}
              </h2>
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
                <div className="form-group">
                  <label className="form-label">Nama pelanggan</label>
                  <input
                    className="form-input"
                    required
                    minLength={2}
                    maxLength={120}
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                  />
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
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
                      value={form.email}
                      onChange={(event) => setForm({ ...form, email: event.target.value })}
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
                      value={form.phone}
                      onChange={(event) => setForm({ ...form, phone: event.target.value })}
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
                    value={form.address}
                    onChange={(event) => setForm({ ...form, address: event.target.value })}
                  />
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 12,
                  }}
                >
                  <div className="form-group">
                    <label className="form-label">
                      NPWP/NIK <span className="form-label-optional">opsional</span>
                    </label>
                    <input
                      className="form-input"
                      maxLength={80}
                      value={form.taxId}
                      onChange={(event) => setForm({ ...form, taxId: event.target.value })}
                    />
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
                </div>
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
