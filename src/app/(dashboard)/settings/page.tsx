'use client';

import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { Building2, Tag, Users, Plus, Edit2, Trash2, X, Save, Mail, Upload, ImageIcon, CheckCircle, AlertTriangle, Palette, MessageCircle, User, KeyRound, ShieldCheck, Shield, Monitor, LogOut } from 'lucide-react';
import { signOut, useSession } from 'next-auth/react';
import SortableList from '@/components/SortableList';
import ThemeSelect from '@/components/ThemeSelect';
import UpgradePrompt from '@/components/UpgradePrompt';
import ProductTour from '@/components/ProductTour';
import { getInitials } from '@/lib/utils';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';

type SettingsTab = 'profil' | 'perusahaan' | 'keamanan' | 'kategori' | 'anggota' | 'whatsapp';

type WhatsAppLink = {
  id: string;
  phoneE164: string | null;
  status: 'ACTIVE' | 'PENDING';
  hasPendingCode?: boolean;
  pairingExpiresAt: string | null;
  verifiedAt: string | null;
};

function parseSettingsTab(value: string | null): SettingsTab | null {
  if (value === 'akun') return 'profil';
  if (
    value === 'profil' ||
    value === 'perusahaan' ||
    value === 'keamanan' ||
    value === 'kategori' ||
    value === 'anggota' ||
    value === 'whatsapp'
  ) {
    return value;
  }
  return null;
}

export default function SettingsPage() {
  const guardedFetch = useGuardedFetch();
  const { data: session, update } = useSession();
  const searchParams = useSearchParams();
  const [accountType, setAccountType] = useState<string | null>(
    () => ((session?.user as { accountType?: string } | undefined)?.accountType ?? null)
  );
  const resolvedAccountType = accountType ?? (session?.user as { accountType?: string } | undefined)?.accountType ?? 'BUSINESS';
  const isBusinessAccount = resolvedAccountType === 'BUSINESS';
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    const fromQuery = parseSettingsTab(searchParams.get('tab'));
    if (fromQuery === 'kategori') return 'kategori';
    if (fromQuery === 'profil') return 'profil';
    if (fromQuery === 'keamanan') return 'keamanan';
    if (fromQuery === 'anggota') return 'anggota';
    if (fromQuery === 'whatsapp') return 'whatsapp';
    if (fromQuery === 'perusahaan') return 'perusahaan';
    return 'profil';
  });
  const [isLoading, setIsLoading] = useState(true);

  // Data
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileGender, setProfileGender] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAvatar, setProfileAvatar] = useState<string | null>(null);
  const [hasPassword, setHasPassword] = useState(true);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [twoFactorStep, setTwoFactorStep] = useState<'idle' | 'code'>('idle');
  const [twoFactorAction, setTwoFactorAction] = useState<'enable' | 'disable'>('enable');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [isSavingTwoFactor, setIsSavingTwoFactor] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [passwordStep, setPasswordStep] = useState<'request' | 'code' | 'password'>('request');
  const [passwordCode, setPasswordCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  type DeviceItem = {
    id: string;
    deviceLabel: string;
    lastActiveAt: string;
    createdAt: string;
    isCurrent: boolean;
  };
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [revokingDeviceId, setRevokingDeviceId] = useState<string | null>(null);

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
  const [whatsAppConfigured, setWhatsAppConfigured] = useState(false);
  const [whatsAppFeatureEnabled, setWhatsAppFeatureEnabled] = useState(true);
  const [whatsAppLink, setWhatsAppLink] = useState<WhatsAppLink | null>(null);
  const [whatsAppPhone, setWhatsAppPhone] = useState('');
  const [whatsAppOtp, setWhatsAppOtp] = useState('');
  const [whatsAppBusy, setWhatsAppBusy] = useState(false);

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
      } catch {
        /* ignore */
      }
    };
    loadAccountType();
  }, [session]);

  useEffect(() => {
    const fromQuery = parseSettingsTab(searchParams.get('tab'));
    if (fromQuery) {
      setActiveTab(fromQuery);
      return;
    }
    if (searchParams.get('tour') === '1') {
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

  const formatDeviceActivity = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    const diffMs = Date.now() - date.getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Baru saja';
    if (mins < 60) return `${mins} menit lalu`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} jam lalu`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days} hari lalu`;
    return date.toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const fetchDevices = async () => {
    try {
      const currentId =
        (session?.user as { deviceSessionId?: string | null } | undefined)?.deviceSessionId || undefined;
      const regRes = await fetch('/api/profile/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceSessionId: currentId }),
      });
      if (regRes.ok) {
        const regData = await regRes.json().catch(() => ({}));
        if (regData.deviceSessionId && regData.deviceSessionId !== currentId) {
          await update({ deviceSessionId: regData.deviceSessionId });
        }
      }
    } catch {
      /* continue to list */
    }

    const res = await fetch('/api/profile/devices');
    if (!res.ok) {
      setDevices([]);
      return;
    }
    const data = await res.json();
    setDevices(Array.isArray(data.devices) ? data.devices : []);
  };

  const fetchProfileData = async () => {
    const res = await fetch('/api/profile');
    if (res.ok) {
      const data = await res.json();
      setProfileName(data.name || '');
      setProfileEmail(data.email || '');
      setProfileGender(data.gender || '');
      setProfilePhone(data.phone || '');
      setProfileAvatar(data.avatar || null);
      setAvatarPreview(data.avatar || null);
      setHasPassword(data.hasPassword !== false);
      setTwoFactorEnabled(Boolean(data.twoFactorEnabled));
    } else {
      setProfileName(session?.user?.name || '');
      setProfileEmail(session?.user?.email || '');
      setProfileGender('');
      setProfilePhone('');
      setProfileAvatar(session?.user?.image || null);
      setAvatarPreview(session?.user?.image || null);
      setHasPassword(true);
      setTwoFactorEnabled(Boolean((session?.user as { twoFactorEnabled?: boolean } | undefined)?.twoFactorEnabled));
    }
    setAvatarFile(null);
    setRemoveAvatar(false);
    setPasswordStep('request');
    setPasswordCode('');
    setNewPassword('');
    setConfirmPassword('');
    setTwoFactorStep('idle');
    setTwoFactorCode('');
    if (avatarInputRef.current) avatarInputRef.current.value = '';
  };

  const fetchWhatsAppData = async () => {
    const res = await fetch('/api/whatsapp/link');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Gagal memuat status WhatsApp');
    }

    setWhatsAppConfigured(Boolean(data.configured));
    setWhatsAppFeatureEnabled(data.featureEnabled !== false);
    setWhatsAppLink(data.link || null);
    if (data.link?.phoneE164) {
      setWhatsAppPhone(data.link.phoneE164);
    }
  };

  const fetchData = async () => {
    setIsLoading(true);
    try {
      if (activeTab === 'profil') {
        await fetchProfileData();
      } else if (activeTab === 'keamanan') {
        await fetchProfileData();
        await fetchDevices();
      } else if (activeTab === 'perusahaan') {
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
        await fetchWhatsAppData();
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

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showFeedback('error', 'File harus berupa gambar');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showFeedback('error', 'Ukuran foto maksimal 2MB');
      return;
    }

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
    setIsSavingProfile(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('name', profileName);
      formData.append('gender', profileGender);
      formData.append('phone', profilePhone);
      if (avatarFile) formData.append('avatar', avatarFile);
      if (removeAvatar) formData.append('removeAvatar', 'true');

      const res = await fetch('/api/profile', {
        method: 'PUT',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Gagal menyimpan profil');
        return;
      }
      await update({ name: data.name, image: data.avatar || null });
      setProfileName(data.name || '');
      setProfileGender(data.gender || '');
      setProfilePhone(data.phone || '');
      setProfileAvatar(data.avatar || null);
      setAvatarPreview(data.avatar || null);
      setAvatarFile(null);
      setRemoveAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      showFeedback('success', 'Profil berhasil disimpan');
    } catch {
      showFeedback('error', 'Gagal menyimpan profil');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSendPasswordCode = async () => {
    setIsSavingPassword(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/profile/password', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Gagal mengirim kode verifikasi');
        return;
      }
      setPasswordCode('');
      setPasswordStep('code');
      showFeedback('success', data.message || 'Kode verifikasi telah dikirim ke email Anda');
    } catch {
      showFeedback('error', 'Gagal mengirim kode verifikasi');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleVerifyPasswordCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPassword(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/profile/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', code: passwordCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Kode verifikasi tidak valid');
        return;
      }
      setPasswordStep('password');
      showFeedback('success', 'Kode benar. Silakan buat password baru.');
    } catch {
      showFeedback('error', 'Gagal memverifikasi kode');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPassword(true);
    setFeedback(null);

    if (newPassword !== confirmPassword) {
      showFeedback('error', 'Konfirmasi password tidak cocok');
      setIsSavingPassword(false);
      return;
    }

    try {
      const res = await fetch('/api/profile/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: passwordCode, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Gagal mengganti password');
        return;
      }
      setPasswordStep('request');
      setPasswordCode('');
      setNewPassword('');
      setConfirmPassword('');
      setHasPassword(true);
      showFeedback('success', data.message || 'Password berhasil diganti');
    } catch {
      showFeedback('error', 'Gagal mengganti password');
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleStartTwoFactor = async (action: 'enable' | 'disable') => {
    setIsSavingTwoFactor(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/profile/two-factor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Gagal mengirim kode verifikasi');
        return;
      }
      setTwoFactorAction(action);
      setTwoFactorStep('code');
      setTwoFactorCode('');
      showFeedback('success', data.message || 'Kode verifikasi telah dikirim ke email Anda');
    } catch {
      showFeedback('error', 'Gagal mengirim kode verifikasi');
    } finally {
      setIsSavingTwoFactor(false);
    }
  };

  const handleConfirmTwoFactor = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingTwoFactor(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/profile/two-factor', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: twoFactorAction, code: twoFactorCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Gagal mengubah setelan 2FA');
        return;
      }
      setTwoFactorEnabled(Boolean(data.twoFactorEnabled));
      setTwoFactorStep('idle');
      setTwoFactorCode('');
      // JWT re-syncs twoFactorEnabled/verified from DB; client cannot set these directly.
      await update({});
      showFeedback('success', data.message || 'Setelan 2FA berhasil diperbarui');
    } catch {
      showFeedback('error', 'Gagal mengubah setelan 2FA');
    } finally {
      setIsSavingTwoFactor(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string, isCurrent: boolean) => {
    const label = isCurrent ? 'perangkat ini' : 'perangkat tersebut';
    if (!window.confirm(`Keluarkan sesi dari ${label}? ${isCurrent ? 'Anda akan keluar dari akun.' : ''}`)) {
      return;
    }
    setRevokingDeviceId(deviceId);
    setFeedback(null);
    try {
      const res = await fetch('/api/profile/devices', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceSessionId: deviceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Gagal mengeluarkan perangkat');
        return;
      }
      if (data.revokedCurrent) {
        await signOut({ callbackUrl: '/login' });
        return;
      }
      setDevices((prev) => prev.filter((d) => d.id !== deviceId));
      showFeedback('success', data.message || 'Perangkat berhasil dikeluarkan');
    } catch {
      showFeedback('error', 'Gagal mengeluarkan perangkat');
    } finally {
      setRevokingDeviceId(null);
    }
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
        // JWT re-syncs companyName/logo from DB (client cannot set privileged claims).
        await update({});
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
        const res = await guardedFetch(`/api/categories/${id}`, { method: 'DELETE' });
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
        const res = await guardedFetch(`/api/members/${id}`, { method: 'DELETE' });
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

  const handleStartWhatsAppPairing = async (e: React.FormEvent) => {
    e.preventDefault();
    setWhatsAppBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/whatsapp/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: whatsAppPhone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Gagal mengirim kode WhatsApp');
        if (data.link) setWhatsAppLink(data.link);
        return;
      }

      setWhatsAppLink(data.link || null);
      setWhatsAppOtp('');
      showFeedback('success', data.hint || 'Kode OTP telah dikirim ke WhatsApp Anda.');
    } catch {
      showFeedback('error', 'Gagal mengirim kode WhatsApp');
    } finally {
      setWhatsAppBusy(false);
    }
  };

  const handleVerifyWhatsAppOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setWhatsAppBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/whatsapp/link', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: whatsAppOtp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Kode OTP tidak valid');
        return;
      }

      setWhatsAppLink(data.link || null);
      setWhatsAppOtp('');
      showFeedback('success', data.message || 'WhatsApp berhasil terhubung');
    } catch {
      showFeedback('error', 'Gagal memverifikasi kode OTP');
    } finally {
      setWhatsAppBusy(false);
    }
  };

  const handleRefreshWhatsApp = async () => {
    setWhatsAppBusy(true);
    setFeedback(null);
    try {
      await fetchWhatsAppData();
    } catch (error) {
      showFeedback(
        'error',
        error instanceof Error ? error.message : 'Gagal memuat status WhatsApp'
      );
    } finally {
      setWhatsAppBusy(false);
    }
  };

  const handleUnlinkWhatsApp = async () => {
    if (!window.confirm('Putuskan nomor WhatsApp dari workspace ini?')) return;

    setWhatsAppBusy(true);
    setFeedback(null);
    try {
      const res = await guardedFetch('/api/whatsapp/link', { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showFeedback('error', data.error || 'Gagal memutuskan WhatsApp');
        return;
      }

      setWhatsAppLink(null);
      setWhatsAppPhone('');
      setWhatsAppOtp('');
      showFeedback('success', 'Nomor WhatsApp berhasil diputuskan');
    } catch {
      showFeedback('error', 'Gagal memutuskan WhatsApp');
    } finally {
      setWhatsAppBusy(false);
    }
  };

  return (
    <div className="settings-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Pengaturan</h1>
          <p className="page-subtitle">Kelola profil, keamanan, kategori, anggota, dan WhatsApp</p>
        </div>
        <div className="settings-theme-control">
          <span className="settings-theme-label">
            <Palette size={15} /> Tema
          </span>
          <ThemeSelect inline />
        </div>
      </div>

      <div className="settings-layout">
        <aside className="settings-nav" aria-label="Menu pengaturan">
          <div className="settings-nav-label">Menu</div>
          <button
            type="button"
            className={`settings-nav-item ${activeTab === 'profil' ? 'active' : ''}`}
            onClick={() => setActiveTab('profil')}
          >
            <User size={16} /> Profil
          </button>
          <button
            type="button"
            className={`settings-nav-item ${activeTab === 'perusahaan' ? 'active' : ''}`}
            onClick={() => setActiveTab('perusahaan')}
          >
            <Building2 size={16} /> Profil Perusahaan
          </button>
          <button
            type="button"
            className={`settings-nav-item ${activeTab === 'keamanan' ? 'active' : ''}`}
            onClick={() => setActiveTab('keamanan')}
          >
            <Shield size={16} /> Keamanan
          </button>
          <button
            type="button"
            className={`settings-nav-item ${activeTab === 'kategori' ? 'active' : ''}`}
            data-tour="settings-tab-kategori"
            onClick={() => setActiveTab('kategori')}
          >
            <Tag size={16} /> Kategori
          </button>
          <button
            type="button"
            className={`settings-nav-item ${activeTab === 'anggota' ? 'active' : ''}`}
            onClick={() => setActiveTab('anggota')}
          >
            <Users size={16} /> Anggota
          </button>
          <button
            type="button"
            className={`settings-nav-item ${activeTab === 'whatsapp' ? 'active' : ''}`}
            onClick={() => setActiveTab('whatsapp')}
          >
            <MessageCircle size={16} /> WhatsApp
            {!whatsAppFeatureEnabled && (
              <span className="badge badge-amber" style={{ marginLeft: 'auto', fontSize: '0.68rem' }}>
                Pro
              </span>
            )}
          </button>
        </aside>

        <div className="settings-main">
          <div className="settings-main-heading">
            <h2 className="settings-main-title">
              {activeTab === 'profil'
                ? 'Profil'
                : activeTab === 'perusahaan'
                  ? 'Profil Perusahaan'
                  : activeTab === 'keamanan'
                    ? 'Keamanan'
                    : activeTab === 'kategori'
                      ? 'Kategori'
                      : activeTab === 'anggota'
                        ? 'Anggota'
                        : 'WhatsApp'}
            </h2>
            <p className="settings-main-desc">
              {activeTab === 'profil'
                ? 'Foto, nama, gender, dan nomor HP Anda'
                : activeTab === 'perusahaan'
                  ? 'Informasi dan logo perusahaan'
                  : activeTab === 'keamanan'
                    ? 'Password dan autentikasi 2 langkah'
                    : activeTab === 'kategori'
                      ? 'Kelola kategori pemasukan dan pengeluaran'
                      : activeTab === 'anggota'
                        ? 'Undang dan kelola anggota workspace'
                        : 'Hubungkan chatbot untuk mencatat transaksi dari WhatsApp'}
            </p>
          </div>

          <ProductTour phase="CATEGORIES" />

          {feedback && (
            <div
              className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-danger'}`}
              style={{ display: 'flex', alignItems: 'center', gap: 10 }}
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
          ) : activeTab === 'profil' ? (
        <div className="glass-card-static settings-panel">
          <h2 className="settings-panel-title">Profil</h2>
          <form onSubmit={handleSaveProfile} className="auth-form">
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
                      referrerPolicy="no-referrer"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    <div
                      className="sidebar-user-avatar"
                      style={{ width: 72, height: 72, fontSize: '1.25rem' }}
                    >
                      {getInitials(profileName || 'User')}
                    </div>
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
                  {(avatarPreview || profileAvatar) && (
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ color: 'var(--rose)', justifyContent: 'flex-start' }}
                      onClick={handleRemoveAvatar}
                    >
                      Hapus foto
                    </button>
                  )}
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: 0 }}>
                    JPG, PNG, WEBP, atau GIF. Maks. 2MB.
                  </p>
                </div>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="settings-profile-name">
                Nama
              </label>
              <input
                id="settings-profile-name"
                className="form-input"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                required
                minLength={2}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="settings-profile-gender">
                Gender
              </label>
              <select
                id="settings-profile-gender"
                className="form-select"
                value={profileGender}
                onChange={(e) => setProfileGender(e.target.value)}
              >
                <option value="">Pilih gender</option>
                <option value="MALE">Laki-laki</option>
                <option value="FEMALE">Perempuan</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="settings-profile-phone">
                No. HP
              </label>
              <input
                id="settings-profile-phone"
                type="tel"
                className="form-input"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: 16 }} disabled={isSavingProfile}>
              <Save size={18} /> {isSavingProfile ? 'Menyimpan...' : 'Simpan Profil'}
            </button>
          </form>
        </div>
      ) : activeTab === 'keamanan' ? (
        <>
        <div className="two-col-grid">
          <div className="glass-card-static settings-panel">
            <h2 className="settings-panel-title">
              <KeyRound size={18} style={{ display: 'inline', marginRight: 8, verticalAlign: 'middle' }} />
              {hasPassword ? 'Ganti Password' : 'Buat Password'}
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              {passwordStep === 'request'
                ? hasPassword
                  ? 'Kami akan mengirim kode verifikasi ke email akun Anda.'
                  : 'Akun Anda masuk lewat Google. Buat password agar bisa juga login dengan email.'
                : passwordStep === 'code'
                  ? `Masukkan kode 6 digit yang dikirim ke ${profileEmail || 'email Anda'}.`
                  : hasPassword
                    ? 'Buat password baru untuk akun Anda.'
                    : 'Buat password untuk akun Anda.'}
            </p>

            {passwordStep === 'request' && (
              <div className="auth-form">
                <div className="form-group">
                  <label className="form-label">Email</label>
                  <input className="form-input" type="email" value={profileEmail} disabled />
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginTop: 8 }}
                  disabled={isSavingPassword || !profileEmail}
                  onClick={handleSendPasswordCode}
                >
                  <Mail size={18} />
                  {isSavingPassword ? 'Mengirim...' : 'Kirim Kode Verifikasi'}
                </button>
              </div>
            )}

            {passwordStep === 'code' && (
              <form onSubmit={handleVerifyPasswordCode} className="auth-form">
                <div className="form-group">
                  <label className="form-label" htmlFor="settings-pw-code">
                    Kode verifikasi (6 digit)
                  </label>
                  <input
                    id="settings-pw-code"
                    type="text"
                    className="form-input"
                    value={passwordCode}
                    onChange={(e) => setPasswordCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    required
                    autoFocus
                  />
                </div>
                <button type="submit" className="btn btn-primary" style={{ marginTop: 8 }} disabled={isSavingPassword}>
                  <ShieldCheck size={18} />
                  {isSavingPassword ? 'Memverifikasi...' : 'Verifikasi Kode'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ marginTop: 8 }}
                  disabled={isSavingPassword}
                  onClick={handleSendPasswordCode}
                >
                  <Mail size={18} /> Kirim ulang kode
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ marginTop: 8, justifyContent: 'flex-start' }}
                  disabled={isSavingPassword}
                  onClick={() => {
                    setPasswordStep('request');
                    setPasswordCode('');
                  }}
                >
                  Batalkan
                </button>
              </form>
            )}

            {passwordStep === 'password' && (
              <form onSubmit={handleChangePassword} className="auth-form">
                <div className="form-group">
                  <label className="form-label" htmlFor="settings-pw-new">
                    {hasPassword ? 'Password baru' : 'Password'}
                  </label>
                  <input
                    id="settings-pw-new"
                    type="password"
                    className="form-input"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    autoFocus
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="settings-pw-confirm">
                    {hasPassword ? 'Konfirmasi password baru' : 'Konfirmasi password'}
                  </label>
                  <input
                    id="settings-pw-confirm"
                    type="password"
                    className="form-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                    autoComplete="new-password"
                  />
                </div>
                <button type="submit" className="btn btn-primary" style={{ marginTop: 16 }} disabled={isSavingPassword}>
                  <KeyRound size={18} />{' '}
                  {isSavingPassword
                    ? 'Menyimpan...'
                    : hasPassword
                      ? 'Simpan Password Baru'
                      : 'Buat Password'}
                </button>
              </form>
            )}
          </div>

          <div className="glass-card-static settings-panel">
            <h2 className="settings-panel-title">
              <Shield size={18} style={{ display: 'inline', marginRight: 8, verticalAlign: 'middle' }} />
              Autentikasi 2 Langkah
            </h2>
            <p style={{ margin: '0 0 16px', fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Setelah aktif, setiap login dan aksi hapus data penting akan meminta kode dari email Anda.
            </p>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexWrap: 'wrap',
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                marginBottom: twoFactorStep === 'code' ? 16 : 0,
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>
                  Status: {twoFactorEnabled ? 'Aktif' : 'Nonaktif'}
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  Kode dikirim ke {profileEmail || 'email akun'}
                </div>
              </div>
              {twoFactorStep === 'idle' && (
                <button
                  type="button"
                  className={`btn btn-sm ${twoFactorEnabled ? 'btn-secondary' : 'btn-primary'}`}
                  disabled={isSavingTwoFactor || !profileEmail}
                  onClick={() => handleStartTwoFactor(twoFactorEnabled ? 'disable' : 'enable')}
                >
                  {isSavingTwoFactor
                    ? 'Mengirim...'
                    : twoFactorEnabled
                      ? 'Nonaktifkan 2FA'
                      : 'Aktifkan 2FA'}
                </button>
              )}
            </div>

            {twoFactorStep === 'code' && (
              <form onSubmit={handleConfirmTwoFactor} className="auth-form">
                <div className="form-group">
                  <label className="form-label" htmlFor="settings-2fa-code">
                    Kode verifikasi (6 digit)
                  </label>
                  <input
                    id="settings-2fa-code"
                    type="text"
                    className="form-input"
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    required
                    autoFocus
                  />
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={isSavingTwoFactor || twoFactorCode.length !== 6}
                  >
                    <ShieldCheck size={18} />
                    {isSavingTwoFactor
                      ? 'Memverifikasi...'
                      : twoFactorAction === 'enable'
                        ? 'Konfirmasi Aktifkan'
                        : 'Konfirmasi Nonaktifkan'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isSavingTwoFactor}
                    onClick={() => handleStartTwoFactor(twoFactorAction)}
                  >
                    <Mail size={18} /> Kirim ulang
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={isSavingTwoFactor}
                    onClick={() => {
                      setTwoFactorStep('idle');
                      setTwoFactorCode('');
                    }}
                  >
                    Batal
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        <div className="glass-card-static settings-panel" style={{ marginTop: 20 }}>
          <h2 className="settings-panel-title">
            <Monitor size={18} style={{ display: 'inline', marginRight: 8, verticalAlign: 'middle' }} />
            Perangkat
          </h2>
          <p style={{ margin: '0 0 16px', fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            Daftar perangkat yang sedang masuk ke akun Anda. Keluarkan sesi jika ada perangkat yang tidak Anda kenali.
          </p>

          {devices.length === 0 ? (
            <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)', padding: '8px 0' }}>
              Belum ada perangkat terdaftar. Perangkat ini akan muncul otomatis setelah Anda aktif di aplikasi.
            </div>
          ) : (
            <div className="settings-cat-list">
              {devices.map((device) => (
                <div key={device.id} className="settings-cat-row">
                  <div className="settings-cat-row-main" style={{ minWidth: 0 }}>
                    <Monitor size={18} style={{ flexShrink: 0, color: 'var(--text-secondary)' }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="settings-cat-name">{device.deviceLabel}</span>
                        {device.isCurrent && (
                          <span
                            style={{
                              fontSize: '0.6875rem',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: 'color-mix(in srgb, var(--primary) 14%, transparent)',
                              color: 'var(--primary)',
                            }}
                          >
                            Perangkat ini
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        Aktif {formatDeviceActivity(device.lastActiveAt)}
                      </div>
                    </div>
                  </div>
                  <div className="settings-cat-actions">
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      disabled={revokingDeviceId === device.id}
                      onClick={() => handleRevokeDevice(device.id, device.isCurrent)}
                      title={device.isCurrent ? 'Keluarkan dan keluar' : 'Keluarkan perangkat'}
                    >
                      <LogOut size={14} />
                      {revokingDeviceId === device.id ? '...' : 'Keluarkan'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        </>
      ) : activeTab === 'perusahaan' ? (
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
        <div className="settings-cats-grid" data-tour="settings-cats">
          <div className="glass-card-static settings-panel settings-cat-panel">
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
            <SortableList
              items={categories.filter((c) => c.type === 'INCOME')}
              onReorder={(next) => handleReorderCategories('INCOME', next)}
              disabled={!isOwnerOrAdmin}
              className="settings-cat-list"
              renderItem={(cat) => (
                <div className="settings-cat-row">
                  <div className="settings-cat-row-main">
                    <span className="settings-cat-dot" style={{ background: cat.color }} />
                    <span className="settings-cat-name">{cat.name}</span>
                  </div>
                  {isOwnerOrAdmin && (
                    <div className="settings-cat-actions">
                      <button className="btn-ghost" onClick={() => { setCatForm(cat); setIsCatModalOpen(true); }} aria-label="Edit kategori">
                        <Edit2 size={14} />
                      </button>
                      <button
                        className="btn-ghost"
                        style={{ color: 'var(--rose)' }}
                        onClick={() => handleDeleteCategory(cat.id)}
                        aria-label="Hapus kategori"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  )}
                </div>
              )}
            />
          </div>

          <div className="glass-card-static settings-panel settings-cat-panel">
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
            <SortableList
              items={categories.filter((c) => c.type === 'EXPENSE')}
              onReorder={(next) => handleReorderCategories('EXPENSE', next)}
              disabled={!isOwnerOrAdmin}
              className="settings-cat-list"
              renderItem={(cat) => (
                <div className="settings-cat-row">
                  <div className="settings-cat-row-main">
                    <span className="settings-cat-dot" style={{ background: cat.color }} />
                    <span className="settings-cat-name">{cat.name}</span>
                  </div>
                  {isOwnerOrAdmin && (
                    <div className="settings-cat-actions">
                      <button className="btn-ghost" onClick={() => { setCatForm(cat); setIsCatModalOpen(true); }} aria-label="Edit kategori">
                        <Edit2 size={14} />
                      </button>
                      <button
                        className="btn-ghost"
                        style={{ color: 'var(--rose)' }}
                        onClick={() => handleDeleteCategory(cat.id)}
                        aria-label="Hapus kategori"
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
                memberUsage.effectivePlan === 'FREE' || memberUsage.effectivePlan === 'BASIC'
                  ? 'Plan saat ini hanya 1 anggota (owner). Upgrade ke Pro untuk 2 anggota, atau Business untuk unlimited.'
                  : 'Batas anggota Pro (2) sudah penuh. Upgrade ke Business untuk anggota unlimited.'
              }
              upgradePlan={
                memberUsage.effectivePlan === 'FREE' || memberUsage.effectivePlan === 'BASIC'
                  ? 'PRO'
                  : 'BUSINESS'
              }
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
      ) : activeTab === 'whatsapp' ? (
        <div className="glass-card-static settings-panel">
          <div className="settings-panel-header">
            <div>
              <h3>Chatbot WhatsApp</h3>
              <p className="settings-panel-desc">
                Catat pemasukan/pengeluaran, cek saldo, transfer, dan ringkasan dari chat.
              </p>
            </div>
            <span
              className={`badge badge-${
                !whatsAppFeatureEnabled
                  ? 'amber'
                  : whatsAppLink?.status === 'ACTIVE'
                    ? 'emerald'
                    : 'amber'
              }`}
            >
              {!whatsAppFeatureEnabled
                ? 'Pro'
                : whatsAppLink?.status === 'ACTIVE'
                  ? 'Terhubung'
                  : whatsAppLink?.status === 'PENDING'
                    ? 'Menunggu OTP'
                    : 'Belum terhubung'}
            </span>
          </div>

          {!whatsAppFeatureEnabled ? (
            <>
              <UpgradePrompt message="Chatbot WhatsApp tersedia di paket Pro dan Business untuk mencatat transaksi, cek saldo, transfer, dan ringkasan dari chat." />
              <div className="settings-wa">
                <div className="settings-wa-status">
                  <div className="settings-wa-status-icon" aria-hidden>
                    <img src="/brand/whatsapp.svg" alt="" width={26} height={26} />
                  </div>
                  <div className="settings-wa-status-body">
                    <span className="settings-wa-phone">Fitur terkunci</span>
                    <p className="settings-wa-meta">
                      Upgrade ke Pro untuk menghubungkan nomor WhatsApp ke workspace ini.
                    </p>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
          {!whatsAppConfigured && (
            <div className="alert alert-warning" style={{ marginBottom: 18 }}>
              <AlertTriangle size={18} />
              <span>
                WhatsApp Cloud API belum dikonfigurasi di server. Admin perlu mengisi token dan ID nomor
                WhatsApp agar chatbot dapat mengirim balasan.
              </span>
            </div>
          )}

          {whatsAppLink?.status === 'ACTIVE' ? (
            <div className="settings-wa">
              <div className="settings-wa-status">
                <div className="settings-wa-status-icon" aria-hidden>
                  <img src="/brand/whatsapp.svg" alt="" width={26} height={26} />
                </div>
                <div className="settings-wa-status-body">
                  <span className="settings-wa-phone">
                    {whatsAppLink.phoneE164?.startsWith('62')
                      ? `+${whatsAppLink.phoneE164}`
                      : whatsAppLink.phoneE164}
                  </span>
                  <p className="settings-wa-meta">
                    Aktif di workspace ini
                    {whatsAppLink.verifiedAt
                      ? ` sejak ${new Date(whatsAppLink.verifiedAt).toLocaleString('id-ID')}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="settings-wa-examples">
                <p className="form-label">Contoh pesan</p>
                <div className="settings-wa-examples-list">
                  <span className="settings-wa-chip">beli bensin 75rb</span>
                  <span className="settings-wa-chip">jual kopi 50 ribu</span>
                  <span className="settings-wa-chip">saldo</span>
                  <span className="settings-wa-chip">ringkas</span>
                  <span className="settings-wa-chip">cek saran transfer</span>
                </div>
              </div>

              <div className="settings-wa-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleRefreshWhatsApp}
                  disabled={whatsAppBusy}
                >
                  {whatsAppBusy ? 'Memuat...' : 'Perbarui status'}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={handleUnlinkWhatsApp}
                  disabled={whatsAppBusy}
                >
                  Putuskan WhatsApp
                </button>
              </div>
            </div>
          ) : (
            <div className="settings-wa">
              <form onSubmit={handleStartWhatsAppPairing} className="auth-form">
                <div className="form-group">
                  <label className="form-label" htmlFor="settings-whatsapp-phone">
                    Nomor WhatsApp
                  </label>
                  <input
                    id="settings-whatsapp-phone"
                    className="form-input"
                    type="tel"
                    inputMode="tel"
                    placeholder="Contoh: 081234567890"
                    value={whatsAppPhone}
                    onChange={(e) => setWhatsAppPhone(e.target.value)}
                    required
                  />
                  <p className="settings-wa-hint">
                    Kode OTP dikirim ke nomor ini, lalu dimasukkan di bawah untuk menyelesaikan
                    pairing.
                  </p>
                </div>

                <div className="settings-wa-actions">
                  <button type="submit" className="btn btn-primary" disabled={whatsAppBusy}>
                    {whatsAppBusy
                      ? 'Mengirim...'
                      : whatsAppLink?.status === 'PENDING'
                        ? 'Kirim ulang kode'
                        : 'Kirim kode OTP'}
                  </button>
                  {whatsAppLink?.status === 'PENDING' && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleRefreshWhatsApp}
                      disabled={whatsAppBusy}
                    >
                      Perbarui status
                    </button>
                  )}
                </div>
              </form>

              {whatsAppLink?.status === 'PENDING' && (
                <form onSubmit={handleVerifyWhatsAppOtp} className="auth-form">
                  <div className="settings-wa-otp-box">
                    <div>
                      <p style={{ margin: '0 0 6px', color: 'var(--text-secondary)' }}>
                        Masukkan kode 6 digit dari WhatsApp
                        {whatsAppLink.phoneE164
                          ? ` (${
                              whatsAppLink.phoneE164.startsWith('62')
                                ? `+${whatsAppLink.phoneE164}`
                                : whatsAppLink.phoneE164
                            })`
                          : ''}
                        .
                      </p>
                      <p className="settings-wa-hint" style={{ marginTop: 0 }}>
                        Berlaku sampai{' '}
                        {whatsAppLink.pairingExpiresAt
                          ? new Date(whatsAppLink.pairingExpiresAt).toLocaleString('id-ID')
                          : '15 menit setelah dikirim'}
                        .
                      </p>
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" htmlFor="settings-whatsapp-otp">
                        Kode OTP
                      </label>
                      <input
                        id="settings-whatsapp-otp"
                        className="form-input"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="\d{6}"
                        maxLength={6}
                        placeholder="123456"
                        value={whatsAppOtp}
                        onChange={(e) =>
                          setWhatsAppOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        required
                      />
                    </div>
                    <div className="settings-wa-actions">
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={whatsAppBusy || whatsAppOtp.length !== 6}
                      >
                        {whatsAppBusy ? 'Memverifikasi...' : 'Verifikasi & hubungkan'}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}
            </>
          )}
        </div>
      ) : (
        <div className="glass-card-static settings-panel">
          <div className="empty-state">
            <p
              style={{
                margin: 0,
                fontSize: '0.9375rem',
                color: 'var(--text-secondary)',
              }}
            >
              Pengaturan tidak tersedia.
            </p>
          </div>
        </div>
      )}
        </div>
      </div>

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
