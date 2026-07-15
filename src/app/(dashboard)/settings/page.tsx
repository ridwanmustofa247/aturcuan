'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { Building2, Tag, Users, Plus, Edit2, Trash2, X, Save, Mail, Upload, ImageIcon, CheckCircle, AlertTriangle, Palette, MessageCircle } from 'lucide-react';
import { useSession } from 'next-auth/react';
import SortableList from '@/components/SortableList';
import ThemeSelect from '@/components/ThemeSelect';
import UpgradePrompt from '@/components/UpgradePrompt';
import ProductTour from '@/components/ProductTour';

export default function SettingsPage() {
  const { data: session, update } = useSession();
  const searchParams = useSearchParams();
  const [accountType, setAccountType] = useState<string | null>(
    () => ((session?.user as { accountType?: string } | undefined)?.accountType ?? null)
  );
  const resolvedAccountType = accountType ?? (session?.user as { accountType?: string } | undefined)?.accountType ?? 'BUSINESS';
  const isBusinessAccount = resolvedAccountType === 'BUSINESS';
  const [activeTab, setActiveTab] = useState<'perusahaan' | 'kategori' | 'anggota' | 'whatsapp'>(() =>
    searchParams.get('tab') === 'kategori' ? 'kategori' : 'perusahaan'
  );
  const [isLoading, setIsLoading] = useState(true);

  // Data
  const [company, setCompany] = useState({ name: '', address: '', phone: '', logo: '' as string | null });
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [isSavingCompany, setIsSavingCompany] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [memberUsage, setMemberUsage] = useState<{
    members: number;
    maxMembers: number | null;
    effectivePlan: string;
    canInvite: boolean;
  } | null>(null);
  const [inviteBusy, setInviteBusy] = useState(false);

  const [waPhone, setWaPhone] = useState('');
  const [waBusy, setWaBusy] = useState(false);
  const [waConfigured, setWaConfigured] = useState(false);
  const [waLink, setWaLink] = useState<{
    id: string;
    phoneE164: string | null;
    status: string;
    pairingCode: string | null;
    pairingExpiresAt: string | null;
    verifiedAt: string | null;
  } | null>(null);

  // Modals state
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [catForm, setCatForm] = useState({ id: '', name: '', type: 'INCOME', color: '#64748b', icon: 'Circle' });

  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [memberForm, setMemberForm] = useState({ email: '', name: '', role: 'STAFF' });

  const isOwnerOrAdmin = session?.user && ((session.user as any).role === 'OWNER' || (session.user as any).role === 'ADMIN');
  const isOwner = session?.user && (session.user as any).role === 'OWNER';

  useEffect(() => {
    const loadAccountType = async () => {
      try {
        const res = await fetch('/api/company');
        if (!res.ok) return;
        const data = await res.json();
        const type = data.accountType || (session?.user as { accountType?: string } | undefined)?.accountType || 'BUSINESS';
        setAccountType(type);
        if (type === 'INDIVIDUAL') {
          setActiveTab((tab) => (tab === 'perusahaan' ? 'kategori' : tab));
        }
      } catch {
        /* ignore */
      }
    };
    loadAccountType();
  }, [session]);

  useEffect(() => {
    if (searchParams.get('tab') === 'kategori' || searchParams.get('tour') === '1') {
      setActiveTab('kategori');
    }
  }, [searchParams]);

  useEffect(() => {
    setFeedback(null);
    fetchData();
  }, [activeTab]);

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const showFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
  };

  const fetchData = async () => {
    setIsLoading(true);
    try {
      if (activeTab === 'perusahaan') {
        const res = await fetch('/api/company');
        if (res.ok) {
          const data = await res.json();
          setCompany({
            name: data.name || '',
            address: data.address || '',
            phone: data.phone || '',
            logo: data.logo || null,
          });
          setLogoPreview(data.logo || null);
          setLogoFile(null);
          setRemoveLogo(false);
        }
      } else if (activeTab === 'kategori') {
        const res = await fetch('/api/categories');
        if (res.ok) setCategories(await res.json());
      } else if (activeTab === 'anggota') {
        const res = await fetch('/api/members');
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.members || [];
          setMembers(list);
          setMemberUsage(
            Array.isArray(data)
              ? null
              : data.usage || null
          );
        }
      } else if (activeTab === 'whatsapp') {
        const res = await fetch('/api/whatsapp/link');
        if (res.ok) {
          const data = await res.json();
          setWaConfigured(Boolean(data.configured));
          setWaLink(data.link || null);
          if (data.link?.phoneE164) setWaPhone(data.link.phoneE164);
        }
      }
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showFeedback('error', 'File harus berupa gambar');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showFeedback('error', 'Ukuran logo maksimal 2MB');
      return;
    }

    setLogoFile(file);
    setRemoveLogo(false);
    setLogoPreview(URL.createObjectURL(file));
  };

  const handleRemoveLogo = () => {
    setLogoFile(null);
    setLogoPreview(null);
    setRemoveLogo(true);
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingCompany(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('name', company.name);
      formData.append('address', company.address || '');
      formData.append('phone', company.phone || '');
      if (logoFile) formData.append('logo', logoFile);
      if (removeLogo) formData.append('removeLogo', 'true');

      const res = await fetch('/api/company', {
        method: 'PUT',
        body: formData,
      });
      if (res.ok) {
        const updated = await res.json();
        setCompany({
          name: updated.name || '',
          address: updated.address || '',
          phone: updated.phone || '',
          logo: updated.logo || null,
        });
        setLogoPreview(updated.logo || null);
        setLogoFile(null);
        setRemoveLogo(false);
        await update({
          companyName: updated.name,
          companyLogo: updated.logo || null,
        });
        showFeedback('success', 'Profil perusahaan berhasil disimpan');
      } else {
        const data = await res.json().catch(() => null);
        showFeedback('error', data?.error || 'Gagal menyimpan profil perusahaan');
      }
    } catch (error) {
      showFeedback('error', 'Gagal menyimpan profil perusahaan');
    } finally {
      setIsSavingCompany(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const isEdit = !!catForm.id;
      const url = isEdit ? `/api/categories/${catForm.id}` : '/api/categories';
      const method = isEdit ? 'PUT' : 'POST';
      
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(catForm)
      });

      if (res.ok) {
        setIsCatModalOpen(false);
        showFeedback('success', isEdit ? 'Kategori berhasil diperbarui' : 'Kategori berhasil ditambahkan');
        fetchData();
      } else {
        const data = await res.json().catch(() => null);
        showFeedback('error', data?.error || 'Gagal menyimpan kategori');
      }
    } catch (error) {
      showFeedback('error', 'Gagal menyimpan kategori');
    }
  };

  const handleDeleteCategory = async (id: string) => {
    if (confirm('Yakin hapus kategori ini?')) {
      try {
        const res = await fetch(`/api/categories/${id}`, { method: 'DELETE' });
        if (res.ok) {
          showFeedback('success', 'Kategori berhasil dihapus');
          fetchData();
        } else {
          const data = await res.json();
          showFeedback('error', data.error || 'Gagal menghapus kategori');
        }
      } catch (error) {
        showFeedback('error', 'Gagal menghapus kategori');
      }
    }
  };

  const handleReorderCategories = async (type: 'INCOME' | 'EXPENSE', nextTyped: any[]) => {
    const others = categories.filter((c) => c.type !== type);
    const nextAll = type === 'INCOME' ? [...nextTyped, ...others] : [...others, ...nextTyped];
    setCategories(nextAll);
    try {
      await fetch('/api/categories/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: nextTyped.map((c) => c.id) }),
      });
    } catch (error) {
      console.error('Error reordering categories:', error);
      fetchData();
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteBusy(true);
    try {
      const res = await fetch('/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(memberForm),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setIsMemberModalOpen(false);
        setMemberForm({ email: '', name: '', role: 'STAFF' });
        const invite = data.invite;
        if (invite?.emailSent) {
          showFeedback('success', 'Undangan terkirim ke email anggota.');
        } else if (invite?.isNewUser && invite?.temporaryPassword) {
          showFeedback(
            'success',
            `Anggota ditambahkan, tapi email gagal dikirim${invite.emailError ? ` (${invite.emailError})` : ''}. Password sementara: ${invite.temporaryPassword}`
          );
        } else if (invite?.isNewUser === false) {
          showFeedback(
            'success',
            `Anggota ditambahkan, tapi email undangan gagal dikirim${invite.emailError ? ` (${invite.emailError})` : ''}. Minta mereka login lalu pilih workspace ini.`
          );
        } else {
          showFeedback('success', 'Anggota berhasil ditambahkan');
        }
        fetchData();
      } else if (data.code === 'MEMBER_LIMIT') {
        showFeedback('error', data.error || 'Batas anggota plan tercapai. Upgrade untuk menambah anggota.');
      } else {
        showFeedback('error', data.error || 'Gagal mengundang anggota');
      }
    } catch {
      showFeedback('error', 'Gagal mengundang anggota');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRemoveMember = async (id: string) => {
    if (confirm('Yakin hapus anggota ini?')) {
      try {
        const res = await fetch(`/api/members/${id}`, { method: 'DELETE' });
        if (res.ok) {
          showFeedback('success', 'Anggota berhasil dihapus');
          fetchData();
        } else {
          showFeedback('error', 'Gagal menghapus anggota');
        }
      } catch (error) {
        showFeedback('error', 'Gagal menghapus anggota');
      }
    }
  };

  const handleChangeRole = async (id: string, newRole: string) => {
    try {
      const res = await fetch(`/api/members/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole })
      });
      if (res.ok) {
        showFeedback('success', 'Role anggota berhasil diubah');
        fetchData();
      } else {
        showFeedback('error', 'Gagal mengubah role');
      }
    } catch (error) {
      showFeedback('error', 'Gagal mengubah role');
    }
  };

  const handleLinkWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaBusy(true);
    try {
      const res = await fetch('/api/whatsapp/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: waPhone }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setWaLink(data.link || null);
        showFeedback(
          'success',
          data.hint ||
            `Kirim ke bot: hubungkan ${data.link?.pairingCode || ''}`
        );
      } else {
        showFeedback('error', data.error || 'Gagal membuat kode pairing');
      }
    } catch {
      showFeedback('error', 'Gagal menghubungkan WhatsApp');
    } finally {
      setWaBusy(false);
    }
  };

  const handleUnlinkWhatsApp = async () => {
    if (!confirm('Putuskan koneksi WhatsApp untuk workspace ini?')) return;
    setWaBusy(true);
    try {
      const res = await fetch('/api/whatsapp/link', { method: 'DELETE' });
      if (res.ok) {
        setWaLink(null);
        showFeedback('success', 'WhatsApp diputuskan');
      } else {
        showFeedback('error', 'Gagal memutuskan WhatsApp');
      }
    } catch {
      showFeedback('error', 'Gagal memutuskan WhatsApp');
    } finally {
      setWaBusy(false);
    }
  };

  return (
    <div className="settings-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Pengaturan</h1>
          <p className="page-subtitle">
            {isBusinessAccount
              ? 'Kelola profil perusahaan, kategori, anggota, dan WhatsApp'
              : 'Kelola kategori, anggota, dan WhatsApp'}
          </p>
        </div>
        <div className="settings-theme-control">
          <span className="settings-theme-label">
            <Palette size={15} />
            Tema
          </span>
          <ThemeSelect inline />
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: '20px' }}>
        {isBusinessAccount && (
          <button className={`tab ${activeTab === 'perusahaan' ? 'active' : ''}`} onClick={() => setActiveTab('perusahaan')}>
            <Building2 size={16} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'middle' }} /> Perusahaan
          </button>
        )}
        <button
          className={`tab ${activeTab === 'kategori' ? 'active' : ''}`}
          data-tour="settings-tab-kategori"
          onClick={() => setActiveTab('kategori')}
        >
          <Tag size={16} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'middle' }} /> Kategori
        </button>
        <button className={`tab ${activeTab === 'anggota' ? 'active' : ''}`} onClick={() => setActiveTab('anggota')}>
          <Users size={16} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'middle' }} /> Anggota
        </button>
        <button className={`tab ${activeTab === 'whatsapp' ? 'active' : ''}`} onClick={() => setActiveTab('whatsapp')}>
          <MessageCircle size={16} style={{ display: 'inline', marginRight: '6px', verticalAlign: 'middle' }} /> WhatsApp
        </button>
      </div>

      <ProductTour phase="CATEGORIES" />

      {feedback && (
        <div
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-danger'}`}
          style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: 10 }}
        >
          {feedback.type === 'success' ? <CheckCircle size={18} /> : <AlertTriangle size={18} />}
          <span style={{ flex: 1 }}>{feedback.message}</span>
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: '2px' }}
            onClick={() => setFeedback(null)}
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="glass-card-static settings-panel" style={{ textAlign: 'center' }}>
          Memuat...
        </div>
      ) : activeTab === 'perusahaan' && isBusinessAccount ? (
        <div className="glass-card-static settings-panel">
          <h2 className="settings-panel-title">Profil Perusahaan</h2>
          <form onSubmit={handleSaveCompany} className="auth-form">
            <div className="form-group">
              <label className="form-label">Logo Perusahaan</label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                <div
                  style={{
                    width: '72px',
                    height: '72px',
                    borderRadius: '14px',
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {logoPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logoPreview} alt="Preview logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <ImageIcon size={28} />
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleLogoChange}
                    disabled={!isOwnerOrAdmin}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!isOwnerOrAdmin}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload size={16} /> {logoPreview ? 'Ganti Logo' : 'Upload Logo'}
                  </button>
                  {logoPreview && isOwnerOrAdmin && (
                    <button type="button" className="btn-ghost" style={{ color: 'var(--rose)', justifyContent: 'flex-start' }} onClick={handleRemoveLogo}>
                      Hapus Logo
                    </button>
                  )}
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: 0 }}>
                    JPG, PNG, WEBP, atau GIF. Maksimal 2MB.
                  </p>
                </div>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Nama Perusahaan</label>
              <input type="text" className="form-input" value={company.name || ''} onChange={e => setCompany({...company, name: e.target.value})} required />
            </div>
            <div className="form-group">
              <label className="form-label">Alamat Lengkap</label>
              <textarea className="form-input" rows={3} value={company.address || ''} onChange={e => setCompany({...company, address: e.target.value})} />
            </div>
            <div className="form-group">
              <label className="form-label">Nomor Telepon</label>
              <input type="tel" className="form-input" value={company.phone || ''} onChange={e => setCompany({...company, phone: e.target.value})} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: '16px' }} disabled={!isOwnerOrAdmin || isSavingCompany}>
              <Save size={18} /> {isSavingCompany ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
            {!isOwnerOrAdmin && <p style={{ fontSize: '0.8125rem', color: 'var(--amber)', marginTop: '8px' }}>Hanya Admin/Owner yang dapat mengubah profil.</p>}
          </form>
        </div>
      ) : activeTab === 'kategori' ? (
        <div className="two-col-grid" data-tour="settings-cats">
          <div className="glass-card-static settings-panel">
            <div className="settings-panel-header">
              <h3>Kategori Pemasukan</h3>
              {isOwnerOrAdmin && (
                <button
                  className="btn btn-sm btn-secondary"
                  onClick={() => { setCatForm({ id: '', name: '', type: 'INCOME', color: '#10b981', icon: 'Circle' }); setIsCatModalOpen(true); }}
                >
                  <Plus size={16} /> Tambah
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <SortableList
                items={categories.filter((c) => c.type === 'INCOME')}
                onReorder={(next) => handleReorderCategories('INCOME', next)}
                disabled={!isOwnerOrAdmin}
                style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
                renderItem={(cat) => (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px',
                      background: 'var(--surface)',
                      borderRadius: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: cat.color }} />
                      <span>{cat.name}</span>
                    </div>
                    {isOwnerOrAdmin && (
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button className="btn-ghost" onClick={() => { setCatForm(cat); setIsCatModalOpen(true); }}>
                          <Edit2 size={14} />
                        </button>
                        <button
                          className="btn-ghost"
                          style={{ color: 'var(--rose)' }}
                          onClick={() => handleDeleteCategory(cat.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              />
            </div>
          </div>

          <div className="glass-card-static settings-panel">
            <div className="settings-panel-header">
              <h3>Kategori Pengeluaran</h3>
              {isOwnerOrAdmin && (
                <button
                  className="btn btn-sm btn-secondary"
                  onClick={() => { setCatForm({ id: '', name: '', type: 'EXPENSE', color: '#f43f5e', icon: 'Circle' }); setIsCatModalOpen(true); }}
                >
                  <Plus size={16} /> Tambah
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <SortableList
                items={categories.filter((c) => c.type === 'EXPENSE')}
                onReorder={(next) => handleReorderCategories('EXPENSE', next)}
                disabled={!isOwnerOrAdmin}
                style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
                renderItem={(cat) => (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px',
                      background: 'var(--surface)',
                      borderRadius: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: cat.color }} />
                      <span>{cat.name}</span>
                    </div>
                    {isOwnerOrAdmin && (
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button className="btn-ghost" onClick={() => { setCatForm(cat); setIsCatModalOpen(true); }}>
                          <Edit2 size={14} />
                        </button>
                        <button
                          className="btn-ghost"
                          style={{ color: 'var(--rose)' }}
                          onClick={() => handleDeleteCategory(cat.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              />
            </div>
          </div>
        </div>
      ) : activeTab === 'anggota' ? (
        <div className="glass-card-static settings-panel">
          <div className="settings-panel-header">
            <div>
              <h3>Daftar Anggota</h3>
              <p className="settings-panel-desc">
                Kelola siapa saja yang memiliki akses ke workspace ini
                {memberUsage
                  ? ` · ${memberUsage.members}${
                      memberUsage.maxMembers != null
                        ? ` / ${memberUsage.maxMembers}`
                        : ' / ∞'
                    } anggota`
                  : ''}
                .
              </p>
            </div>
            {isOwnerOrAdmin && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setIsMemberModalOpen(true)}
                disabled={memberUsage ? !memberUsage.canInvite : false}
                title={
                  memberUsage && !memberUsage.canInvite
                    ? 'Batas anggota plan tercapai'
                    : undefined
                }
              >
                <Plus size={18} /> Undang Anggota
              </button>
            )}
          </div>

          {memberUsage && !memberUsage.canInvite && (
            <UpgradePrompt
              message={
                memberUsage.effectivePlan === 'FREE'
                  ? 'Plan Free hanya 1 anggota (owner). Upgrade ke Pro untuk 2 anggota, atau Business untuk unlimited.'
                  : 'Batas anggota Pro (2) sudah penuh. Upgrade ke Business untuk anggota unlimited.'
              }
              upgradePlan={memberUsage.effectivePlan === 'FREE' ? 'PRO' : 'BUSINESS'}
            />
          )}

          {!isOwnerOrAdmin && (
            <p style={{ fontSize: '0.875rem', color: 'var(--amber)', marginBottom: 16 }}>
              Hanya Owner/Admin yang dapat mengundang anggota baru.
            </p>
          )}

          <table className="report-table">
            <thead>
              <tr>
                <th>Nama</th>
                <th>Email</th>
                <th>Role</th>
                {isOwnerOrAdmin && <th style={{ textAlign: 'center' }}>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {members.length === 0 ? (
                <tr>
                  <td colSpan={isOwnerOrAdmin ? 4 : 3} style={{ color: 'var(--text-secondary)' }}>
                    Belum ada data anggota.
                  </td>
                </tr>
              ) : (
                members.map((member) => (
                  <tr key={member.id}>
                    <td>{member.user.name}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{member.user.email}</td>
                    <td>
                      <span
                        className={`badge badge-${
                          member.role === 'OWNER'
                            ? 'purple'
                            : member.role === 'ADMIN'
                              ? 'blue'
                              : member.role === 'STAFF'
                                ? 'emerald'
                                : 'amber'
                        }`}
                      >
                        {member.role}
                      </span>
                    </td>
                    {isOwnerOrAdmin && (
                      <td style={{ textAlign: 'center' }}>
                        {member.role !== 'OWNER' && (
                          <>
                            <select
                              className="form-select"
                              style={{
                                padding: '4px 24px 4px 8px',
                                fontSize: '0.75rem',
                                display: 'inline-block',
                                width: 'auto',
                                marginRight: '8px',
                              }}
                              value={member.role}
                              onChange={(e) => handleChangeRole(member.id, e.target.value)}
                              disabled={!isOwner}
                            >
                              <option value="ADMIN">Admin</option>
                              <option value="STAFF">Staff</option>
                              <option value="VIEWER">Viewer</option>
                            </select>
                            <button
                              className="btn-ghost"
                              style={{ color: 'var(--rose)', padding: '4px' }}
                              onClick={() => handleRemoveMember(member.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="glass-card-static settings-panel">
          <div className="settings-panel-header">
            <div>
              <h3>WhatsApp Bot</h3>
              <p className="settings-panel-desc">
                Catat pemasukan &amp; pengeluaran lewat chat AI. Laporan di dashboard tetap dari transaksi yang sama.
              </p>
            </div>
          </div>

          {!waConfigured && (
            <div className="alert alert-danger" style={{ marginBottom: 16 }}>
              Server belum siap kirim WhatsApp. Isi <code>WHATSAPP_TOKEN</code> dan{' '}
              <code>WHATSAPP_PHONE_NUMBER_ID</code> di <code>.env</code>, lalu restart{' '}
              <code>npm run dev</code>.
            </div>
          )}

          {waLink?.status === 'ACTIVE' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div
                style={{
                  padding: 16,
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                }}
              >
                <p style={{ margin: 0, fontWeight: 600 }}>Terhubung</p>
                <p style={{ margin: '6px 0 0', color: 'var(--text-secondary)' }}>
                  +{waLink.phoneE164}
                  {waLink.verifiedAt
                    ? ` · sejak ${new Date(waLink.verifiedAt).toLocaleString('id-ID')}`
                    : ''}
                </p>
              </div>
              <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                Contoh chat: <em>beli bensin 75rb</em>, <em>jual kopi 50 ribu</em>, atau <em>ringkas</em>.
                Bot akan minta konfirmasi YA sebelum menyimpan.
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ alignSelf: 'flex-start', color: 'var(--rose)' }}
                disabled={waBusy}
                onClick={handleUnlinkWhatsApp}
              >
                Putuskan WhatsApp
              </button>
            </div>
          ) : (
            <form onSubmit={handleLinkWhatsApp} className="auth-form" style={{ maxWidth: 420 }}>
              <div className="form-group">
                <label className="form-label">Nomor WhatsApp Anda</label>
                <input
                  type="tel"
                  className="form-input"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="0812xxxxxxx atau 62812xxxxxxx"
                  required
                />
              </div>
              {waLink?.status === 'PENDING' && waLink.pairingCode && (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: '1px dashed var(--border)',
                    background: 'var(--surface)',
                    marginBottom: 16,
                  }}
                >
                  <p style={{ margin: 0, fontWeight: 600 }}>Kode pairing: {waLink.pairingCode}</p>
                  <p style={{ margin: '8px 0 0', fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    Dari nomor di atas, kirim ke bot AturCuan:
                    <br />
                    <strong>hubungkan {waLink.pairingCode}</strong>
                    {waLink.pairingExpiresAt
                      ? ` (berlaku sampai ${new Date(waLink.pairingExpiresAt).toLocaleTimeString('id-ID')})`
                      : ''}
                  </p>
                </div>
              )}
              <button type="submit" className="btn btn-primary" disabled={waBusy}>
                <MessageCircle size={18} />
                {waBusy ? 'Memproses...' : waLink?.status === 'PENDING' ? 'Buat Kode Baru' : 'Hubungkan WhatsApp'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Category Modal */}
      {isCatModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '400px' }}>
            <div className="modal-header">
              <h2>{catForm.id ? 'Edit Kategori' : 'Tambah Kategori'}</h2>
              <button className="btn-ghost" onClick={() => setIsCatModalOpen(false)}><X size={20} /></button>
            </div>
            <form onSubmit={handleSaveCategory}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Tipe</label>
                  <select className="form-select" value={catForm.type} onChange={e => setCatForm({...catForm, type: e.target.value})} disabled={!!catForm.id}>
                    <option value="INCOME">Pemasukan</option>
                    <option value="EXPENSE">Pengeluaran</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Nama Kategori</label>
                  <input type="text" className="form-input" value={catForm.name} onChange={e => setCatForm({...catForm, name: e.target.value})} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Warna</label>
                  <input type="color" className="form-input" style={{ height: '40px', padding: '4px 8px' }} value={catForm.color} onChange={e => setCatForm({...catForm, color: e.target.value})} />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setIsCatModalOpen(false)}>Batal</button>
                <button type="submit" className="btn btn-primary">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invite Member Modal */}
      {isMemberModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '450px' }}>
            <div className="modal-header">
              <h2>Undang Anggota Tim</h2>
              <button
                className="btn-ghost"
                onClick={() => setIsMemberModalOpen(false)}
                type="button"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleInviteMember}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Nama Anggota</label>
                  <input
                    type="text"
                    className="form-input"
                    value={memberForm.name}
                    onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                    placeholder="Budi Santoso"
                    required
                    minLength={2}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input
                    type="email"
                    className="form-input"
                    value={memberForm.email}
                    onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                    placeholder="budi@email.com"
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Role Akses</label>
                  <select
                    className="form-select"
                    value={memberForm.role}
                    onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                  >
                    {isOwner && <option value="ADMIN">Admin (Akses penuh)</option>}
                    <option value="STAFF">Staff (Input & lihat data)</option>
                    <option value="VIEWER">Viewer (Hanya lihat)</option>
                  </select>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '8px', lineHeight: 1.45 }}>
                    Undangan dikirim ke email. Jika belum punya akun, password sementara dibuat
                    otomatis. Pastikan SMTP sudah dikonfigurasi agar email terkirim.
                  </p>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsMemberModalOpen(false)}
                  disabled={inviteBusy}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={inviteBusy}>
                  <Mail size={18} />
                  {inviteBusy ? 'Mengirim...' : 'Undang Anggota'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
