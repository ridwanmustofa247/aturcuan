'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession, signOut } from 'next-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  User,
  KeyRound,
  Settings,
  LogOut,
  ChevronUp,
  ChevronDown,
  X,
  Upload,
  Palette,
  Shield,
  Building2,
  Plus,
  Sparkles,
  Mail,
  MessageCircle,
} from 'lucide-react';
import { getInitials } from '@/lib/utils';
import ThemeSelect from '@/components/ThemeSelect';

type ModalKind = 'profile' | 'password' | 'workspace' | 'workspace-upgrade' | 'workspace-limit' | null;
type AccountType = 'INDIVIDUAL' | 'BUSINESS';

type WorkspaceItem = {
  id: string;
  name: string;
  logo?: string | null;
  accountType: string;
  role: string;
  plan: string;
  planLabel: string;
  isCurrent: boolean;
  isOwner: boolean;
};

type WorkspacesResponse = {
  workspaces: WorkspaceItem[];
  ownedCount: number;
  maxOwned: number;
  canCreate: boolean;
  canUseBusinessAccountType: boolean;
  createBlockedReason: 'upgrade_business' | 'contact_admin' | null;
  support: {
    email: string;
    phone: string;
    whatsapp: string;
    contactPath: string;
    billingPath: string;
  };
};

function UserAvatar({
  name,
  image,
  size = 36,
}: {
  name: string;
  image?: string | null;
  size?: number;
}) {
  if (image) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        alt={name}
        className="sidebar-user-avatar"
        style={{ width: size, height: size, objectFit: 'cover' }}
      />
    );
  }

  return (
    <div className="sidebar-user-avatar" style={{ width: size, height: size }}>
      {getInitials(name || 'User')}
    </div>
  );
}

export default function UserAccountMenu({
  isCollapsed,
  onNavigate,
}: {
  isCollapsed: boolean;
  onNavigate?: () => void;
}) {
  const { data: session, update } = useSession();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const [sidebarName, setSidebarName] = useState('');
  const [sidebarImage, setSidebarImage] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [workspacesData, setWorkspacesData] = useState<WorkspacesResponse | null>(null);
  const [workspacesLoading, setWorkspacesLoading] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceAccountType, setWorkspaceAccountType] = useState<AccountType>('INDIVIDUAL');
  const [workspaceDropdownOpen, setWorkspaceDropdownOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSidebarName(session?.user?.name || '');
    setSidebarImage(session?.user?.image || null);
  }, [session?.user?.name, session?.user?.image]);

  useEffect(() => {
    if (!menuOpen) {
      setWorkspaceDropdownOpen(false);
      return;
    }
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWorkspaceDropdownOpen(false);
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const currentCompanyId = (session?.user as { companyId?: string } | undefined)?.companyId;

  useEffect(() => {
    if (!menuOpen) return;

    let cancelled = false;
    const loadWorkspaces = async () => {
      setWorkspacesLoading(true);
      try {
        const res = await fetch('/api/workspaces');
        if (!res.ok) return;
        const data = (await res.json()) as WorkspacesResponse;
        if (!cancelled) setWorkspacesData(data);
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setWorkspacesLoading(false);
      }
    };

    loadWorkspaces();
    return () => {
      cancelled = true;
    };
  }, [menuOpen, currentCompanyId]);

  const applyWorkspaceSession = async (payload: Record<string, unknown>) => {
    await update(payload);
    router.refresh();
    window.location.assign('/dashboard');
  };

  const handleSwitchWorkspace = async (companyId: string) => {
    if (switchingId || companyId === currentCompanyId) {
      return;
    }
    setSwitchingId(companyId);
    setError('');
    try {
      const res = await fetch('/api/workspaces/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal beralih workspace');
        return;
      }
      setMenuOpen(false);
      await applyWorkspaceSession(data.session);
    } catch {
      setError('Gagal beralih workspace');
    } finally {
      setSwitchingId(null);
    }
  };

  const openModal = async (kind: ModalKind) => {
    setMenuOpen(false);
    setError('');
    setSuccess('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setWorkspaceName('');
    setWorkspaceAccountType('INDIVIDUAL');

    if (kind === 'profile') {
      setName(session?.user?.name || '');
      setEmail(session?.user?.email || '');
      setAvatar(session?.user?.image || null);
      setAvatarFile(null);
      setAvatarPreview(session?.user?.image || null);
      setRemoveAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      try {
        const res = await fetch('/api/profile');
        if (res.ok) {
          const data = await res.json();
          setName(data.name || '');
          setEmail(data.email || '');
          setAvatar(data.avatar || null);
          setAvatarPreview(data.avatar || null);
        }
      } catch {
        /* use session fallback */
      }
    }

    setModal(kind);
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('File harus berupa gambar');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Ukuran foto maksimal 2MB');
      return;
    }

    setError('');
    setAvatarFile(file);
    setRemoveAvatar(false);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleRemoveAvatar = () => {
    setAvatarFile(null);
    setAvatarPreview(null);
    setRemoveAvatar(true);
    if (avatarInputRef.current) avatarInputRef.current.value = '';
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const formData = new FormData();
      formData.append('name', name);
      if (avatarFile) formData.append('avatar', avatarFile);
      if (removeAvatar) formData.append('removeAvatar', 'true');

      const res = await fetch('/api/profile', {
        method: 'PUT',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan profil');
        return;
      }
      await update({ name: data.name, image: data.avatar || null });
      setSidebarName(data.name);
      setSidebarImage(data.avatar || null);
      setAvatar(data.avatar || null);
      setAvatarPreview(data.avatar || null);
      setAvatarFile(null);
      setRemoveAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      setSuccess('Profil berhasil disimpan');
    } catch {
      setError('Gagal menyimpan profil');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');

    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok');
      setSaving(false);
      return;
    }

    try {
      const res = await fetch('/api/profile/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mengganti password');
        return;
      }
      setSuccess('Password berhasil diganti');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setError('Gagal mengganti password');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: workspaceName,
          accountType: workspaceAccountType,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal membuat workspace');
        return;
      }
      setModal(null);
      await applyWorkspaceSession(data.session);
    } catch {
      setError('Gagal membuat workspace');
    } finally {
      setSaving(false);
    }
  };

  const isSuperAdmin = Boolean((session?.user as { isSuperAdmin?: boolean })?.isSuperAdmin);
  const canCreate = Boolean(workspacesData?.canCreate);
  const canUseBusinessAccountType = Boolean(workspacesData?.canUseBusinessAccountType);
  const blockedReason = workspacesData?.createBlockedReason ?? null;
  const support = workspacesData?.support;
  const waHref = support?.whatsapp
    ? `https://wa.me/${support.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(
        'Halo AturCuan, saya pengguna paket Business dan ingin menambah workspace lebih dari 3. Mohon bantuannya.'
      )}`
    : '/contact';
  const mailHref = support?.email
    ? `mailto:${support.email}?subject=${encodeURIComponent('Permintaan workspace tambahan')}&body=${encodeURIComponent(
        'Halo Tim AturCuan,\n\nSaya pengguna paket Business dan ingin menambah workspace lebih dari batas 3.\n\nTerima kasih.'
      )}`
    : '/contact';

  const currentWorkspace =
    workspacesData?.workspaces.find((ws) => ws.id === currentCompanyId) ||
    workspacesData?.workspaces.find((ws) => ws.isCurrent) ||
    null;

  const handleAddWorkspaceClick = () => {
    if (canCreate) {
      openModal('workspace');
      return;
    }
    if (blockedReason === 'contact_admin') {
      openModal('workspace-limit');
      return;
    }
    openModal('workspace-upgrade');
  };

  return (
    <>
      <div className="sidebar-user-wrap" ref={wrapRef}>
        {menuOpen && (
          <div className="sidebar-user-menu" role="menu">
            <div className="workspace-menu-section">
              <div className="workspace-menu-title">Workspace</div>
              <div className="workspace-dropdown">
                <button
                  type="button"
                  className="workspace-dropdown-trigger"
                  aria-haspopup="listbox"
                  aria-expanded={workspaceDropdownOpen}
                  disabled={workspacesLoading || Boolean(switchingId)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setWorkspaceDropdownOpen((v) => !v);
                  }}
                >
                  <span className="workspace-dropdown-logo">
                    {currentWorkspace?.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={currentWorkspace.logo} alt="" />
                    ) : (
                      <Building2 size={14} />
                    )}
                  </span>
                  <span className="workspace-dropdown-text">
                    {workspacesLoading && !workspacesData
                      ? 'Memuat...'
                      : currentWorkspace
                        ? `${currentWorkspace.name} · ${currentWorkspace.planLabel}`
                        : 'Pilih workspace'}
                  </span>
                  <ChevronDown size={14} className="workspace-select-chevron" aria-hidden />
                </button>
                {workspaceDropdownOpen && (
                  <div className="workspace-dropdown-menu" role="listbox">
                    {workspacesData?.workspaces.map((ws) => (
                      <button
                        key={ws.id}
                        type="button"
                        role="option"
                        aria-selected={ws.id === currentCompanyId}
                        className={`workspace-dropdown-option${ws.id === currentCompanyId ? ' active' : ''}`}
                        disabled={switchingId === ws.id}
                        onClick={() => {
                          setWorkspaceDropdownOpen(false);
                          handleSwitchWorkspace(ws.id);
                        }}
                      >
                        <span className="workspace-dropdown-logo">
                          {ws.logo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={ws.logo} alt="" />
                          ) : (
                            <Building2 size={14} />
                          )}
                        </span>
                        <span className="workspace-dropdown-option-body">
                          <span className="workspace-dropdown-option-name">{ws.name}</span>
                          <span className="workspace-dropdown-option-meta">
                            {ws.planLabel}
                            {ws.accountType === 'INDIVIDUAL' ? ' · Individu' : ' · Bisnis'}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="sidebar-user-menu-item workspace-menu-add"
                role="menuitem"
                onClick={handleAddWorkspaceClick}
              >
                <Plus size={16} />
                <span>Tambah workspace</span>
              </button>
              {workspacesData && blockedReason === 'upgrade_business' && (
                <div className="workspace-menu-hint">
                  Multi-workspace tersedia di paket Business (hingga 3).
                </div>
              )}
              {workspacesData && blockedReason === 'contact_admin' && (
                <div className="workspace-menu-hint">
                  Batas 3 workspace tercapai. Hubungi admin untuk penambahan.
                </div>
              )}
              {workspacesData?.canCreate && (
                <div className="workspace-menu-hint">
                  {workspacesData.ownedCount}/{workspacesData.maxOwned} workspace terpakai
                </div>
              )}
            </div>

            <div className="sidebar-user-menu-divider" />

            <button
              type="button"
              className="sidebar-user-menu-item"
              role="menuitem"
              onClick={() => openModal('profile')}
            >
              <User size={16} />
              <span>Profil saya</span>
            </button>
            <button
              type="button"
              className="sidebar-user-menu-item"
              role="menuitem"
              onClick={() => openModal('password')}
            >
              <KeyRound size={16} />
              <span>Ganti password</span>
            </button>
            <Link
              href="/settings"
              className="sidebar-user-menu-item"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onNavigate?.();
              }}
            >
              <Settings size={16} />
              <span>Pengaturan</span>
            </Link>
            {isSuperAdmin && (
              <Link
                href="/admin"
                className="sidebar-user-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onNavigate?.();
                }}
              >
                <Shield size={16} />
                <span>Admin Panel</span>
              </Link>
            )}
            <div
              className="theme-menu-item theme-menu-item--dropdown"
              role="menuitem"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <span className="theme-menu-item-label">
                <Palette size={16} />
                Tema
              </span>
              <ThemeSelect compact />
            </div>
            <div className="sidebar-user-menu-divider" />
            <button
              type="button"
              className="sidebar-user-menu-item danger"
              role="menuitem"
              onClick={() => signOut({ callbackUrl: '/login' })}
            >
              <LogOut size={16} />
              <span>Keluar</span>
            </button>
          </div>
        )}

        <button
          type="button"
          className={`sidebar-user ${menuOpen ? 'open' : ''}`}
          onClick={() => setMenuOpen((v) => !v)}
          title={sidebarName || 'Akun'}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <UserAvatar name={sidebarName || 'User'} image={sidebarImage} />
          <div className="sidebar-user-info">
            <div className="sidebar-user-name">{sidebarName}</div>
            <div className="sidebar-user-company">
              {(session?.user as { accountType?: string; companyName?: string })?.accountType ===
              'INDIVIDUAL'
                ? 'Akun individu'
                : (session?.user as { companyName?: string })?.companyName || 'Perusahaan'}
            </div>
          </div>
          {!isCollapsed && (
            <ChevronUp size={16} className={`sidebar-user-chevron ${menuOpen ? 'open' : ''}`} />
          )}
        </button>
      </div>

      {modal === 'workspace-upgrade' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-content" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Fitur paket Business</h2>
              <button type="button" className="btn-ghost" onClick={() => setModal(null)} aria-label="Tutup">
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div
                style={{
                  display: 'flex',
                  gap: 12,
                  alignItems: 'flex-start',
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--emerald-bg)',
                  border: '1px solid color-mix(in srgb, var(--emerald) 35%, var(--border))',
                  marginBottom: 14,
                }}
              >
                <Sparkles size={20} style={{ color: 'var(--emerald)', flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong style={{ display: 'block', marginBottom: 4 }}>Multi-workspace</strong>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                    Menambah workspace tersedia di paket <strong>Business</strong> (hingga 3 workspace
                    dalam satu langganan). Paket Free dan Pro hanya mendukung 1 workspace.
                  </p>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>
                Nanti saja
              </button>
              <Link
                href={support?.billingPath || '/billing'}
                className="btn btn-primary"
                onClick={() => {
                  setModal(null);
                  onNavigate?.();
                }}
              >
                Lihat paket Business
              </Link>
            </div>
          </div>
        </div>
      )}

      {modal === 'workspace-limit' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-content" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Batas workspace tercapai</h2>
              <button type="button" className="btn-ghost" onClick={() => setModal(null)} aria-label="Tutup">
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <p style={{ margin: '0 0 14px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                Paket Business mencakup maksimal <strong>3 workspace</strong>. Untuk menambah lebih
                dari itu, silakan hubungi admin melalui kontak di bawah ini.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <a
                  href={mailHref}
                  className="sidebar-user-menu-item"
                  style={{ border: '1px solid var(--border)', borderRadius: 10 }}
                >
                  <Mail size={16} />
                  <span>{support?.email || 'Kirim email'}</span>
                </a>
                <a
                  href={waHref}
                  target="_blank"
                  rel="noreferrer"
                  className="sidebar-user-menu-item"
                  style={{ border: '1px solid var(--border)', borderRadius: 10 }}
                >
                  <MessageCircle size={16} />
                  <span>Chat WhatsApp admin</span>
                </a>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>
                Tutup
              </button>
              <Link
                href={support?.contactPath || '/contact'}
                className="btn btn-primary"
                onClick={() => {
                  setModal(null);
                  onNavigate?.();
                }}
              >
                Halaman kontak
              </Link>
            </div>
          </div>
        </div>
      )}

      {modal === 'workspace' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-content" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Tambah workspace</h2>
              <button type="button" className="btn-ghost" onClick={() => setModal(null)} aria-label="Tutup">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleCreateWorkspace}>
              <div className="modal-body">
                {error && <div className="alert alert-danger">{error}</div>}
                <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: 16 }}>
                  Workspace baru ikut plan Business/Pro akun owner Anda (satu langganan untuk hingga 3
                  workspace), lengkap dengan kategori dan rekening default.
                </p>
                <div className="form-group">
                  <label className="form-label">Tipe akun</label>
                  <div className="account-type-grid">
                    <button
                      type="button"
                      className={`account-type-card ${workspaceAccountType === 'INDIVIDUAL' ? 'active' : ''}`}
                      onClick={() => setWorkspaceAccountType('INDIVIDUAL')}
                    >
                      <User size={20} />
                      <div>
                        <strong>Individu</strong>
                        <span>Keuangan pribadi / usaha kecil</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      className={`account-type-card ${workspaceAccountType === 'BUSINESS' ? 'active' : ''}`}
                      disabled={!canUseBusinessAccountType}
                      onClick={() => {
                        if (!canUseBusinessAccountType) return;
                        setWorkspaceAccountType('BUSINESS');
                      }}
                      title={
                        canUseBusinessAccountType
                          ? 'Akun bisnis'
                          : 'Butuh plan Pro/Business pada salah satu workspace Anda'
                      }
                    >
                      <Building2 size={20} />
                      <div>
                        <strong>Bisnis</strong>
                        <span>
                          {canUseBusinessAccountType
                            ? 'Perusahaan atau UMKM'
                            : 'Butuh plan Pro/Business'}
                        </span>
                      </div>
                    </button>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="workspace-name">
                    Nama workspace
                  </label>
                  <input
                    id="workspace-name"
                    className="form-input"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder={
                      workspaceAccountType === 'BUSINESS'
                        ? 'PT Usaha Maju Bersama'
                        : 'Keuangan Pribadi Budi'
                    }
                    required
                    minLength={2}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Membuat...' : 'Buat workspace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'profile' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-content" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Profil saya</h2>
              <button type="button" className="btn-ghost" onClick={() => setModal(null)} aria-label="Tutup">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSaveProfile}>
              <div className="modal-body">
                {error && <div className="alert alert-danger">{error}</div>}
                {success && <div className="alert alert-success">{success}</div>}
                <div className="form-group">
                  <label className="form-label">Foto profil</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                    <div
                      style={{
                        width: 72,
                        height: 72,
                        borderRadius: '50%',
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        color: 'var(--text-secondary)',
                        flexShrink: 0,
                      }}
                    >
                      {avatarPreview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={avatarPreview}
                          alt="Preview foto profil"
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <UserAvatar name={name || 'User'} image={null} size={72} />
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <input
                        ref={avatarInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleAvatarChange}
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => avatarInputRef.current?.click()}
                      >
                        <Upload size={16} /> {avatarPreview ? 'Ganti foto' : 'Upload foto'}
                      </button>
                      {(avatarPreview || avatar) && (
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ color: 'var(--rose)', justifyContent: 'flex-start' }}
                          onClick={handleRemoveAvatar}
                        >
                          Hapus foto
                        </button>
                      )}
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', margin: 0 }}>
                        JPG, PNG, WEBP, atau GIF. Maks. 2MB.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="profile-name">
                    Nama
                  </label>
                  <input
                    id="profile-name"
                    className="form-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="profile-email">
                    Email
                  </label>
                  <input id="profile-email" className="form-input" value={email} disabled />
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: 6 }}>
                    Email tidak dapat diubah.
                  </p>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modal === 'password' && (
        <div className="modal-overlay" onClick={() => setModal(null)}>
          <div className="modal-content" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Ganti password</h2>
              <button type="button" className="btn-ghost" onClick={() => setModal(null)} aria-label="Tutup">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleChangePassword}>
              <div className="modal-body">
                {error && <div className="alert alert-danger">{error}</div>}
                {success && <div className="alert alert-success">{success}</div>}
                <div className="form-group">
                  <label className="form-label" htmlFor="pw-current">
                    Password lama
                  </label>
                  <input
                    id="pw-current"
                    type="password"
                    className="form-input"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="pw-new">
                    Password baru
                  </label>
                  <input
                    id="pw-new"
                    type="password"
                    className="form-input"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="pw-confirm">
                    Konfirmasi password baru
                  </label>
                  <input
                    id="pw-confirm"
                    type="password"
                    className="form-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan...' : 'Ganti password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
