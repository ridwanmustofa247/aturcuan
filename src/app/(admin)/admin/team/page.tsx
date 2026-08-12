'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock3,
  KeyRound,
  Mail,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  UserCog,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import {
  ADMIN_ROLE_DESCRIPTIONS,
  ADMIN_ROLE_LABELS,
  ADMIN_ROLES,
  type AdminRole,
} from '@/lib/admin-permissions';
import { formatDate } from '@/lib/utils';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';

type TeamMember = {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  role: AdminRole | null;
  roleLabel: string;
  enabled: boolean;
  twoFactorEnabled: boolean;
  emailVerified: boolean;
  createdAt: string;
};

type TeamResponse = {
  items: TeamMember[];
  invitations: Array<{
    id: string;
    email: string;
    role: AdminRole;
    roleLabel: string;
    expiresAt: string;
    createdAt: string;
  }>;
  currentUserId: string;
  roles: Array<{
    value: AdminRole;
    label: string;
    description: string;
  }>;
};

const DEFAULT_ROLE: AdminRole = 'SUPPORT';

function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'A';
}

export default function AdminTeamPage() {
  const guardedFetch = useGuardedFetch();
  const [data, setData] = useState<TeamResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AdminRole>(DEFAULT_ROLE);
  const [inviteCandidate, setInviteCandidate] = useState<{
    email: string;
    role: AdminRole;
  } | null>(null);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [editingRole, setEditingRole] = useState<AdminRole>(DEFAULT_ROLE);
  const [disabling, setDisabling] = useState<TeamMember | null>(null);
  const [disableReason, setDisableReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/team');
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Gagal memuat tim admin');
      setData(body);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Gagal memuat tim admin'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 4500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const activeCount = useMemo(
    () => data?.items.filter((member) => member.enabled).length || 0,
    [data]
  );

  const submitAccess = async (
    targetEmail: string,
    targetRole: AdminRole,
    successMessage: string,
    showInModal = true
  ) => {
    setSaving(true);
    if (showInModal) {
      setModalError('');
    } else {
      setError('');
    }
    try {
      const response = await guardedFetch('/api/admin/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          role: targetRole,
          confirmed: true,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (
        !response.ok &&
        showInModal &&
        body.code === 'USER_NOT_FOUND'
      ) {
        setInviteCandidate({ email: targetEmail.trim().toLowerCase(), role: targetRole });
        setModalError(
          'Email belum terdaftar. Anda dapat mengirim undangan pendaftaran.'
        );
        return;
      }
      if (!response.ok) throw new Error(body.error || 'Gagal menyimpan akses admin');
      setFeedback(successMessage);
      setAddOpen(false);
      setEmail('');
      setRole(DEFAULT_ROLE);
      setInviteCandidate(null);
      setModalError('');
      await load();
    } catch (saveError) {
      const message =
        saveError instanceof Error
          ? saveError.message
          : 'Gagal menyimpan akses admin';
      if (showInModal) {
        setModalError(message);
      } else {
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  };

  const submitInvitation = async (
    targetEmail: string,
    targetRole: AdminRole,
    closeModal: boolean
  ) => {
    setSaving(true);
    if (closeModal) {
      setModalError('');
    } else {
      setError('');
    }
    try {
      const response = await guardedFetch('/api/admin/team/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          role: targetRole,
          confirmed: true,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error || 'Gagal mengirim undangan Tim Admin');
      }

      setFeedback(body.message || `Undangan berhasil dikirim ke ${targetEmail}.`);
      if (closeModal) {
        setAddOpen(false);
        setEmail('');
        setRole(DEFAULT_ROLE);
        setInviteCandidate(null);
        setModalError('');
      }
      await load();
    } catch (sendError) {
      const message =
        sendError instanceof Error
          ? sendError.message
          : 'Gagal mengirim undangan Tim Admin';
      if (closeModal) {
        setModalError(message);
      } else {
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  };

  const submitRole = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setModalError('');
    try {
      const response = await guardedFetch(`/api/admin/team/${editing.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: editingRole, confirmed: true }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Gagal mengubah role admin');
      setFeedback('Role admin berhasil diperbarui dan sesi lamanya telah dicabut.');
      setEditing(null);
      await load();
    } catch (saveError) {
      setModalError(
        saveError instanceof Error ? saveError.message : 'Gagal mengubah role admin'
      );
    } finally {
      setSaving(false);
    }
  };

  const submitDisable = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!disabling) return;
    setSaving(true);
    setModalError('');
    try {
      const response = await guardedFetch(`/api/admin/team/${disabling.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confirmed: true,
          reason: disableReason,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Gagal menonaktifkan akses');
      setFeedback('Akses admin dinonaktifkan dan seluruh sesinya telah dicabut.');
      setDisabling(null);
      setDisableReason('');
      await load();
    } catch (saveError) {
      setModalError(
        saveError instanceof Error ? saveError.message : 'Gagal menonaktifkan akses'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-page admin-team-page">
      <div className="admin-page-header">
        <div>
          <div className="admin-page-eyebrow">
            <UserCog size={16} /> Keamanan platform
          </div>
          <h1>Tim Admin</h1>
          <p>
            Berikan akses sesuai pekerjaan tanpa membagikan hak Super Admin kepada
            semua karyawan.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setError('');
            setModalError('');
            setInviteCandidate(null);
            setAddOpen(true);
          }}
        >
          <UserPlus size={16} /> Tambah admin
        </button>
      </div>

      {error ? <div className="alert alert-danger">{error}</div> : null}
      {feedback ? <div className="alert alert-success">{feedback}</div> : null}

      <div className="glass-card-static admin-team-security-note">
        <KeyRound size={20} />
        <div>
          <strong>Tindakan role memerlukan 2FA</strong>
          <p>
            Undangan, penambahan, perubahan role, dan penonaktifan admin dicatat
            dalam Audit Log. Perubahan akses juga mencabut sesi lama.
          </p>
        </div>
      </div>

      <section className="admin-team-role-grid" aria-label="Daftar role admin">
        {ADMIN_ROLES.map((roleName) => (
          <article className="glass-card-static admin-team-role-card" key={roleName}>
            <ShieldCheck size={18} />
            <h2>{ADMIN_ROLE_LABELS[roleName]}</h2>
            <p>{ADMIN_ROLE_DESCRIPTIONS[roleName]}</p>
          </article>
        ))}
      </section>

      <section className="glass-card-static admin-team-list-card">
        <div className="admin-section-heading">
          <div>
            <UserCog size={18} />
            <div>
              <h2>Anggota tim</h2>
              <p>{activeCount} admin aktif</p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="admin-empty">Memuat tim admin...</div>
        ) : !data?.items.length ? (
          <div className="admin-empty">Belum ada anggota tim admin.</div>
        ) : (
          <div className="admin-team-member-list">
            {data.items.map((member) => {
              const isSelf = member.id === data.currentUserId;
              return (
                <article
                  className={`admin-team-member-card ${
                    member.enabled ? '' : 'is-disabled'
                  }`}
                  key={member.id}
                >
                  <div className="admin-team-member-top">
                    <div className="admin-team-member-profile">
                      <span className="admin-team-member-avatar" aria-hidden="true">
                        {getInitials(member.name)}
                      </span>
                      <div className="admin-team-member-identity">
                        <strong>{member.name}</strong>
                        <span>{member.email}</span>
                      </div>
                    </div>
                    <div className="admin-team-member-badges">
                      <span className="badge badge-blue">{member.roleLabel}</span>
                      <span
                        className={`badge ${
                          member.enabled ? 'badge-emerald' : 'badge-gray'
                        }`}
                      >
                        {member.enabled ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                  </div>

                  <div className="admin-team-member-details">
                    <div className="admin-team-member-security">
                      <span className="admin-team-member-label">Keamanan akun</span>
                      <div className="admin-team-security-status">
                        <span className={member.emailVerified ? 'is-ok' : 'is-warning'}>
                          {member.emailVerified
                            ? 'Email terverifikasi'
                            : 'Email belum diverifikasi'}
                        </span>
                        <span className={member.twoFactorEnabled ? 'is-ok' : 'is-warning'}>
                          {member.twoFactorEnabled ? '2FA aktif' : '2FA belum aktif'}
                        </span>
                      </div>
                    </div>

                    <div className="admin-team-member-since">
                      <span className="admin-team-member-label">Terdaftar sejak</span>
                      <strong>{formatDate(member.createdAt)}</strong>
                    </div>

                    <div className="admin-team-actions">
                      {isSelf ? (
                        <span className="admin-team-self-label">
                          <ShieldCheck size={14} /> Akun Anda
                        </span>
                      ) : member.enabled ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setEditing(member);
                              setEditingRole(member.role || DEFAULT_ROLE);
                              setModalError('');
                            }}
                          >
                            <Pencil size={15} /> Ubah role
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm admin-team-disable"
                            onClick={() => {
                              setDisabling(member);
                              setDisableReason('');
                              setModalError('');
                            }}
                          >
                            <UserX size={15} /> Nonaktifkan
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={!member.role || saving}
                          onClick={() =>
                            member.role &&
                            void submitAccess(
                              member.email,
                              member.role,
                              'Akses admin berhasil diaktifkan kembali.',
                              false
                            )
                          }
                        >
                          <CheckCircle2 size={15} /> Aktifkan
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {!loading && data?.invitations?.length ? (
        <section className="glass-card-static admin-team-invitations-card">
          <div className="admin-section-heading">
            <div>
              <Mail size={18} />
              <div>
                <h2>Undangan tertunda</h2>
                <p>
                  {data.invitations.length} undangan menunggu pendaftaran
                </p>
              </div>
            </div>
          </div>
          <div className="admin-team-invitation-list">
            {data.invitations.map((invitation) => (
              <article className="admin-team-invitation-item" key={invitation.id}>
                <div className="admin-team-invitation-main">
                  <span className="admin-team-invitation-icon">
                    <Send size={16} />
                  </span>
                  <div>
                    <strong>{invitation.email}</strong>
                    <span>{invitation.roleLabel}</span>
                  </div>
                </div>
                <div className="admin-team-invitation-expiry">
                  <Clock3 size={14} />
                  Berlaku sampai {formatDate(invitation.expiresAt)}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={saving}
                  onClick={() =>
                    void submitInvitation(
                      invitation.email,
                      invitation.role,
                      false
                    )
                  }
                >
                  <RefreshCw size={14} />
                  {saving ? 'Mengirim...' : 'Kirim ulang'}
                </button>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {addOpen ? (
        <div
          className="modal-overlay"
          onClick={() => {
            setAddOpen(false);
            setModalError('');
            setInviteCandidate(null);
          }}
        >
          <form
            className="modal-content admin-team-modal"
            onSubmit={(event) => {
              event.preventDefault();
              void submitAccess(email, role, 'Akses admin berhasil diberikan.');
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2>Tambah admin</h2>
                <p>
                  Jika email belum terdaftar, Anda dapat mengirim undangan.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setAddOpen(false);
                  setModalError('');
                  setInviteCandidate(null);
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {modalError ? (
                <div className="alert alert-danger admin-team-modal-alert">
                  {modalError}
                </div>
              ) : null}
              <label className="form-group">
                <span>Email akun karyawan</span>
                <input
                  className="form-input"
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setModalError('');
                    setInviteCandidate(null);
                  }}
                  placeholder="nama@perusahaan.com"
                  required
                />
              </label>
              <RoleSelect
                value={role}
                onChange={(nextRole) => {
                  setRole(nextRole);
                  setModalError('');
                  setInviteCandidate(null);
                }}
              />
              {inviteCandidate ? (
                <div className="admin-team-invite-offer">
                  <Mail size={18} />
                  <div>
                    <strong>Kirim undangan pendaftaran?</strong>
                    <p>
                      Kami akan mengirim tautan aman ke{' '}
                      <strong>{inviteCandidate.email}</strong>. Setelah mendaftar,
                      role {ADMIN_ROLE_LABELS[inviteCandidate.role]} diberikan
                      otomatis.
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setAddOpen(false);
                  setModalError('');
                  setInviteCandidate(null);
                }}
              >
                Batal
              </button>
              {inviteCandidate ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() =>
                    void submitInvitation(
                      inviteCandidate.email,
                      inviteCandidate.role,
                      true
                    )
                  }
                >
                  <Send size={15} />
                  {saving ? 'Mengirim...' : 'Kirim undangan'}
                </button>
              ) : (
                <button className="btn btn-primary" disabled={saving}>
                  {saving ? 'Menyimpan...' : 'Berikan akses'}
                </button>
              )}
            </div>
          </form>
        </div>
      ) : null}

      {editing ? (
        <div
          className="modal-overlay"
          onClick={() => {
            setEditing(null);
            setModalError('');
          }}
        >
          <form
            className="modal-content admin-team-modal"
            onSubmit={submitRole}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2>Ubah role {editing.name}</h2>
                <p>Sesi aktif karyawan akan dicabut setelah perubahan.</p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setEditing(null);
                  setModalError('');
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {modalError ? (
                <div className="alert alert-danger admin-team-modal-alert">
                  {modalError}
                </div>
              ) : null}
              <RoleSelect value={editingRole} onChange={setEditingRole} />
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setEditing(null);
                  setModalError('');
                }}
              >
                Batal
              </button>
              <button className="btn btn-primary" disabled={saving}>
                {saving ? 'Menyimpan...' : 'Simpan role'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {disabling ? (
        <div
          className="modal-overlay"
          onClick={() => {
            setDisabling(null);
            setModalError('');
          }}
        >
          <form
            className="modal-content admin-team-modal"
            onSubmit={submitDisable}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2>Nonaktifkan {disabling.name}?</h2>
                <p>Akun AturCuan tetap ada, tetapi akses admin dan seluruh sesi dicabut.</p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setDisabling(null);
                  setModalError('');
                }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              {modalError ? (
                <div className="alert alert-danger admin-team-modal-alert">
                  {modalError}
                </div>
              ) : null}
              <label className="form-group">
                <span>Alasan penonaktifan</span>
                <textarea
                  className="form-input"
                  value={disableReason}
                  onChange={(event) => setDisableReason(event.target.value)}
                  minLength={5}
                  maxLength={500}
                  rows={4}
                  required
                />
              </label>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDisabling(null);
                  setModalError('');
                }}
              >
                Batal
              </button>
              <button className="btn btn-danger" disabled={saving}>
                {saving ? 'Menonaktifkan...' : 'Nonaktifkan akses'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function RoleSelect({
  value,
  onChange,
}: {
  value: AdminRole;
  onChange: (role: AdminRole) => void;
}) {
  return (
    <label className="form-group">
      <span>Role admin</span>
      <select
        className="form-input"
        value={value}
        onChange={(event) => onChange(event.target.value as AdminRole)}
      >
        {ADMIN_ROLES.map((roleName) => (
          <option value={roleName} key={roleName}>
            {ADMIN_ROLE_LABELS[roleName]}
          </option>
        ))}
      </select>
      <small>{ADMIN_ROLE_DESCRIPTIONS[value]}</small>
    </label>
  );
}
