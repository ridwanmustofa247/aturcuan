'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  Edit2,
  LayoutDashboard,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { getInitials } from '@/lib/utils';
import AdminUserDashboardModal from '@/components/AdminUserDashboardModal';
import AdminUserWorkspacesModal, {
  type AdminUserMembership,
} from '@/components/AdminUserWorkspacesModal';
import AdminCompanyTransactionsModal from '@/components/AdminCompanyTransactionsModal';
import { useAdminAccess } from '@/components/AdminAccessProvider';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';
import { PASSWORD_MIN_LENGTH } from '@/lib/password-policy';

type AdminUser = {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  adminRole: string | null;
  hasPassword: boolean;
  createdAt: string;
  memberships: AdminUserMembership[];
};

type UserForm = {
  id: string;
  name: string;
  email: string;
  password: string;
};

const emptyForm: UserForm = {
  id: '',
  name: '',
  email: '',
  password: '',
};

export default function AdminUsersPage() {
  const { hasPermission } = useAdminAccess();
  const guardedFetch = useGuardedFetch();
  const canManageUsers = hasPermission('users.manage');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [dashboardUser, setDashboardUser] = useState<AdminUser | null>(null);
  const [workspacesUser, setWorkspacesUser] = useState<AdminUser | null>(null);
  const [dashboardCompanyId, setDashboardCompanyId] = useState<string | null>(null);
  const [transactionsTarget, setTransactionsTarget] = useState<{
    companyId: string;
    companyName: string;
  } | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
  };

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/users');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFeedback({ type: 'error', message: data.error || 'Gagal memuat user' });
        return;
      }
      setUsers(await res.json());
    } catch {
      setFeedback({ type: 'error', message: 'Gagal memuat user' });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void fetchUsers(), 0);
    return () => window.clearTimeout(timer);
  }, [fetchUsers]);

  const openCreateModal = () => {
    setIsEditing(false);
    setForm(emptyForm);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (user: AdminUser) => {
    setIsEditing(true);
    setForm({
      id: user.id,
      name: user.name,
      email: user.email,
      password: '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setForm(emptyForm);
    setFormError('');
    setIsEditing(false);
  };

  const openDeleteModal = (user: AdminUser) => {
    setDeleteError('');
    setDeleteTarget(user);
  };

  const closeDeleteModal = () => {
    setDeleteTarget(null);
    setDeleteError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const url = isEditing ? `/api/admin/users/${form.id}` : '/api/admin/users';
      const method = isEditing ? 'PUT' : 'POST';
      const body: Record<string, unknown> = {
        name: form.name,
        email: form.email,
      };
      if (form.password) body.password = form.password;

      const res = await guardedFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || 'Gagal menyimpan user');
        return;
      }

      showFeedback(
        'success',
        isEditing ? 'User berhasil diperbarui' : 'User berhasil ditambahkan'
      );
      closeModal();
      fetchUsers();
    } catch {
      setFormError('Gagal menyimpan user');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setDeleteError('');
    try {
      const res = await guardedFetch(`/api/admin/users/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data.error || 'Gagal menghapus user');
        return;
      }
      showFeedback('success', 'User berhasil dihapus');
      closeDeleteModal();
      fetchUsers();
    } catch {
      setDeleteError('Gagal menghapus user');
    } finally {
      setSaving(false);
    }
  };

  const filteredUsers = users.filter((user) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      user.name.toLowerCase().includes(q) ||
      user.email.toLowerCase().includes(q) ||
      user.memberships.some((m) => m.companyName.toLowerCase().includes(q))
    );
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <Shield size={22} style={{ color: 'var(--accent-primary)' }} />
            <h1 className="page-title" style={{ margin: 0 }}>
              Kelola User
            </h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            Lihat, tambah, edit, dan hapus user yang terdaftar di AturCuan
          </p>
        </div>
        {canManageUsers ? (
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            <Plus size={18} />
            Tambah User
          </button>
        ) : null}
      </div>

      {feedback && (
        <div
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-danger'}`}
          style={{ marginBottom: 20 }}
        >
          {feedback.message}
        </div>
      )}

      <div className="glass-card-static" style={{ padding: 20, marginBottom: 20 }}>
        <div style={{ position: 'relative', maxWidth: 360 }}>
          <Search
            size={18}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-tertiary)',
            }}
          />
          <input
            className="form-input"
            style={{ paddingLeft: 40 }}
            placeholder="Cari nama, email, atau perusahaan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="glass-card-static" style={{ padding: 0, overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
            Memuat data user...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
            {search ? 'Tidak ada user yang cocok dengan pencarian.' : 'Belum ada user terdaftar.'}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Perusahaan</th>
                  <th>Login</th>
                  <th>Role</th>
                  <th>Terdaftar</th>
                  <th style={{ width: 190 }}>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {user.avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={user.avatar}
                            alt={user.name}
                            referrerPolicy="no-referrer"
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: '50%',
                              objectFit: 'cover',
                            }}
                          />
                        ) : (
                          <div
                            className="sidebar-user-avatar"
                            style={{ width: 36, height: 36, fontSize: '0.8rem' }}
                          >
                            {getInitials(user.name)}
                          </div>
                        )}
                        <div>
                          <div style={{ fontWeight: 600 }}>{user.name}</div>
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                            {user.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      {user.memberships.length === 0 ? (
                        <span style={{ color: 'var(--text-tertiary)' }}>Belum onboarding</span>
                      ) : (
                        <div style={{ display: 'grid', gap: 6, minWidth: 200 }}>
                          {user.memberships.slice(0, 2).map((membership) => (
                            <div key={membership.companyId}>
                              <div
                                style={{
                                  fontWeight: 600,
                                  wordBreak: 'break-word',
                                  whiteSpace: 'normal',
                                }}
                                title={membership.companyName}
                              >
                                {membership.companyName}
                              </div>
                              <div style={{ color: 'var(--text-tertiary)', fontSize: '0.8rem' }}>
                                {membership.role}
                                {membership.accountType === 'INDIVIDUAL' ? ' · Individu' : ' · Bisnis'}
                                {membership.effectivePlanLabel
                                  ? ` · ${membership.effectivePlanLabel}`
                                  : ''}
                              </div>
                            </div>
                          ))}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{
                              justifyContent: 'flex-start',
                              padding: '2px 0',
                              height: 'auto',
                              color: 'var(--accent-primary)',
                            }}
                            onClick={() => setWorkspacesUser(user)}
                          >
                            <Building2 size={14} />
                            {user.memberships.length > 2
                              ? `Lihat semua (${user.memberships.length})`
                              : 'Detail workspace'}
                          </button>
                        </div>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${user.hasPassword ? 'badge-blue' : 'badge-purple'}`}>
                        {user.hasPassword ? 'Email' : 'Google'}
                      </span>
                    </td>
                    <td>
                      {user.isAdmin ? (
                        <span className="badge badge-amber">
                          <Shield size={12} style={{ marginRight: 4 }} />
                          Admin
                        </span>
                      ) : (
                        <span className="badge">User</span>
                      )}
                    </td>
                    <td>{formatDate(user.createdAt)}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="Ringkasan dashboard"
                          onClick={() => {
                            setDashboardCompanyId(null);
                            setDashboardUser(user);
                          }}
                        >
                          <LayoutDashboard size={16} />
                        </button>
                        <Link
                          className="btn btn-ghost btn-sm"
                          title="Keamanan user"
                          href={`/admin/users/${user.id}`}
                        >
                          <ShieldCheck size={16} />
                        </Link>
                        {canManageUsers ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              title="Edit"
                              onClick={() => openEditModal(user)}
                            >
                              <Edit2 size={16} />
                            </button>
                            <button
                              type="button"
                          className="btn btn-ghost btn-sm"
                          title="Hapus"
                          disabled={user.isAdmin}
                          onClick={() => openDeleteModal(user)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal-content" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{isEditing ? 'Edit User' : 'Tambah User'}</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={closeModal}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                {formError ? (
                  <div
                    className="alert alert-danger"
                    role="alert"
                    aria-live="assertive"
                    style={{ marginBottom: 16 }}
                  >
                    {formError}
                  </div>
                ) : null}
                <div className="form-group">
                  <label className="form-label" htmlFor="admin-user-name">
                    Nama lengkap
                  </label>
                  <input
                    id="admin-user-name"
                    className="form-input"
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    required
                    minLength={2}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="admin-user-email">
                    Email
                  </label>
                  <input
                    id="admin-user-email"
                    type="email"
                    className="form-input"
                    value={form.email}
                    onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="admin-user-password">
                    Password {isEditing && '(kosongkan jika tidak diubah)'}
                  </label>
                  <input
                    id="admin-user-password"
                    type="password"
                    className="form-input"
                    value={form.password}
                    onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                    required={!isEditing}
                    minLength={PASSWORD_MIN_LENGTH}
                    placeholder={isEditing ? 'Biarkan kosong jika tidak diubah' : 'Minimal 8 karakter'}
                    aria-describedby="admin-user-password-help"
                  />
                  <p id="admin-user-password-help" className="form-help-text">
                    {isEditing ? 'Jika diubah: ' : ''}minimal 8 karakter, huruf kapital, angka,
                    dan karakter khusus.
                  </p>
                </div>
                <div className="admin-inline-note">
                  Akses karyawan ke panel diatur terpisah melalui menu Tim Admin.
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeModal}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan...' : isEditing ? 'Simpan Perubahan' : 'Tambah User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {workspacesUser && (
        <AdminUserWorkspacesModal
          user={workspacesUser}
          onClose={() => setWorkspacesUser(null)}
          onOpenDashboard={(companyId) => {
            setDashboardCompanyId(companyId);
            setDashboardUser(workspacesUser);
            setWorkspacesUser(null);
          }}
          onOpenTransactions={(companyId, companyName) => {
            setTransactionsTarget({ companyId, companyName });
            setWorkspacesUser(null);
          }}
        />
      )}

      {transactionsTarget && (
        <AdminCompanyTransactionsModal
          companyId={transactionsTarget.companyId}
          companyName={transactionsTarget.companyName}
          onClose={() => setTransactionsTarget(null)}
        />
      )}

      {dashboardUser && (
        <AdminUserDashboardModal
          user={
            dashboardCompanyId
              ? {
                  ...dashboardUser,
                  memberships: [
                    ...dashboardUser.memberships.filter((m) => m.companyId === dashboardCompanyId),
                    ...dashboardUser.memberships.filter((m) => m.companyId !== dashboardCompanyId),
                  ],
                }
              : dashboardUser
          }
          onClose={() => {
            setDashboardUser(null);
            setDashboardCompanyId(null);
          }}
          onOpenTransactions={(companyId, companyName) => {
            setDashboardUser(null);
            setDashboardCompanyId(null);
            setTransactionsTarget({ companyId, companyName });
          }}
        />
      )}

      {deleteTarget && (
        <div className="modal-overlay" onClick={closeDeleteModal}>
          <div className="modal-content" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Hapus User</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={closeDeleteModal}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {deleteError ? (
                <div
                  className="alert alert-danger"
                  role="alert"
                  aria-live="assertive"
                  style={{ marginBottom: 16 }}
                >
                  {deleteError}
                </div>
              ) : null}
              <p style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Yakin ingin menghapus <strong>{deleteTarget.name}</strong> ({deleteTarget.email})?
                Semua data keanggotaan user ini juga akan dihapus.
              </p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={closeDeleteModal}>
                Batal
              </button>
              <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={saving}>
                {saving ? 'Menghapus...' : 'Hapus User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
