'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  User,
  Settings,
  LogOut,
  ChevronUp,
  ChevronDown,
  X,
  Palette,
  Shield,
  Building2,
  Plus,
  Sparkles,
  Mail,
  MessageCircle,
  Monitor,
  Download,
} from 'lucide-react';
import { getInitials } from '@/lib/utils';
import ThemeSelect from '@/components/ThemeSelect';
import { usePwaInstallOptional } from '@/components/PwaInstallContext';
import { signOutWithPwaCleanup } from '@/lib/logout';

type ModalKind = 'workspace' | 'workspace-upgrade' | 'workspace-limit' | null;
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
  maxOwned: number | null;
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
        referrerPolicy="no-referrer"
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
  const pwa = usePwaInstallOptional();
  const [menuOpen, setMenuOpen] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const [sidebarName, setSidebarName] = useState('');
  const [sidebarImage, setSidebarImage] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [workspacesData, setWorkspacesData] = useState<WorkspacesResponse | null>(null);
  const [workspacesLoading, setWorkspacesLoading] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceAccountType, setWorkspaceAccountType] = useState<AccountType>('INDIVIDUAL');
  const [workspaceDropdownOpen, setWorkspaceDropdownOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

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

  const applyWorkspaceSession = async () => {
    // JWT re-syncs companyId/role from DB (activeCompanyId); client cannot set privileged claims.
    await update({});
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
      await applyWorkspaceSession();
    } catch {
      setError('Gagal beralih workspace');
    } finally {
      setSwitchingId(null);
    }
  };

  const openModal = (kind: ModalKind) => {
    setMenuOpen(false);
    setError('');
    setWorkspaceName('');
    setWorkspaceAccountType('INDIVIDUAL');
    setModal(kind);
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
      await applyWorkspaceSession();
    } catch {
      setError('Gagal membuat workspace');
    } finally {
      setSaving(false);
    }
  };

  const adminUser = session?.user as
    | {
        isSuperAdmin?: boolean;
        adminRole?: string | null;
        adminAccessEnabled?: boolean;
      }
    | undefined;
  const hasAdminAccess = Boolean(
    adminUser?.isSuperAdmin ||
      (adminUser?.adminAccessEnabled && adminUser.adminRole)
  );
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
                  Batas workspace tercapai. Hubungi admin untuk penambahan.
                </div>
              )}
              {workspacesData?.canCreate && (
                <div className="workspace-menu-hint">
                  {workspacesData.ownedCount}/
                  {workspacesData.maxOwned == null ? '∞' : workspacesData.maxOwned} workspace
                  terpakai
                </div>
              )}
            </div>

            <div className="sidebar-user-menu-divider" />

            <Link
              href="/settings?tab=profil"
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
            {pwa && !pwa.isInstalled ? (
              <button
                type="button"
                className="sidebar-user-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  if (pwa.canPromptInstall) {
                    void pwa.install();
                    return;
                  }
                  pwa.showPrompt();
                }}
              >
                {pwa.isDesktop ? <Monitor size={16} /> : <Download size={16} />}
                <span>{pwa.isDesktop ? 'Install aplikasi desktop' : 'Install aplikasi'}</span>
              </button>
            ) : null}
            {hasAdminAccess && (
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
              onClick={() => void signOutWithPwaCleanup({ callbackUrl: '/login' })}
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
    </>
  );
}
