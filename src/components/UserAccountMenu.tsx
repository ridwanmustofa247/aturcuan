'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession, signOut } from 'next-auth/react';
import Link from 'next/link';
import {
  User,
  KeyRound,
  Settings,
  LogOut,
  ChevronUp,
  X,
  Upload,
  Palette,
  Shield,
} from 'lucide-react';
import { getInitials } from '@/lib/utils';
import ThemeSelect from '@/components/ThemeSelect';

type ModalKind = 'profile' | 'password' | null;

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
  const wrapRef = useRef<HTMLDivElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSidebarName(session?.user?.name || '');
    setSidebarImage(session?.user?.image || null);
  }, [session?.user?.name, session?.user?.image]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const openModal = async (kind: ModalKind) => {
    setMenuOpen(false);
    setError('');
    setSuccess('');
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');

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

  const isSuperAdmin = Boolean((session?.user as any)?.isSuperAdmin);

  return (
    <>
      <div className="sidebar-user-wrap" ref={wrapRef}>
        {menuOpen && (
          <div className="sidebar-user-menu" role="menu">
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
          <UserAvatar
            name={sidebarName || 'User'}
            image={sidebarImage}
          />
          <div className="sidebar-user-info">
            <div className="sidebar-user-name">{sidebarName}</div>
            <div className="sidebar-user-company">
              {(session?.user as { accountType?: string; companyName?: string })?.accountType === 'INDIVIDUAL'
                ? 'Akun individu'
                : (session?.user as { companyName?: string })?.companyName || 'Perusahaan'}
            </div>
          </div>
          {!isCollapsed && (
            <ChevronUp
              size={16}
              className={`sidebar-user-chevron ${menuOpen ? 'open' : ''}`}
            />
          )}
        </button>
      </div>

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
                  <label className="form-label" htmlFor="profile-name">Nama</label>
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
                  <label className="form-label" htmlFor="profile-email">Email</label>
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
                  <label className="form-label" htmlFor="pw-current">Password lama</label>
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
                  <label className="form-label" htmlFor="pw-new">Password baru</label>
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
                  <label className="form-label" htmlFor="pw-confirm">Konfirmasi password baru</label>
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
