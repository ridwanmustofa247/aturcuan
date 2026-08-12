'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Laptop,
  LogOut,
  Mail,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { useGuardedFetch } from '@/components/TwoFactorSensitiveProvider';

type Device = {
  id: string;
  deviceLabel: string;
  userAgent: string | null;
  lastActiveAt: string;
  createdAt: string;
  mobileAuthSession: {
    deviceId: string;
    expiresAt: string;
    lastUsedAt: string;
  } | null;
};
type Security = {
  id: string;
  name: string;
  email: string;
  emailVerified: string | null;
  twoFactorEnabled: boolean;
  loginLastAt: string | null;
  activeDeviceCount: number;
  activeDevices: Device[];
  canForceLogout: boolean;
};

export default function AdminUserSecurityPage() {
  const params = useParams<{ id: string }>();
  const guardedFetch = useGuardedFetch();
  const [data, setData] = useState<Security | null>(null);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/users/${params.id}/security`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat keamanan user');
      setData(json);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat keamanan user');
    } finally {
      setLoading(false);
    }
  }, [params.id]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const resend = async () => {
    setAction('resend');
    setError('');
    try {
      const res = await fetch(`/api/admin/users/${params.id}/resend-verification`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal mengirim email');
      setFeedback(json.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim email');
    } finally {
      setAction('');
    }
  };

  const forceLogout = async () => {
    if (!data || !window.confirm(`Keluarkan ${data.name} dari seluruh perangkat?`)) return;
    setAction('logout');
    setError('');
    try {
      const res = await guardedFetch(`/api/admin/users/${params.id}/force-logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, confirmed: true }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memaksa logout');
      setFeedback(json.message);
      setReason('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memaksa logout');
    } finally {
      setAction('');
    }
  };

  if (loading && !data) return <div className="glass-card-static admin-empty">Memuat keamanan user...</div>;
  if (!data) return <div className="alert alert-danger">{error || 'User tidak ditemukan'}</div>;

  return (
    <div className="admin-page">
      <div className="page-header admin-page-header">
        <div>
          <Link href="/admin/users" className="admin-back-link"><ArrowLeft size={16} /> Kembali ke user</Link>
          <div className="admin-title-row"><ShieldCheck size={22} /><h1 className="page-title">Keamanan {data.name}</h1></div>
          <p>{data.email} · login terakhir {formatDate(data.loginLastAt) || 'belum tercatat'}</p>
        </div>
      </div>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      {feedback ? <div className="alert alert-success">{feedback}</div> : null}

      <section className="admin-kpi-grid">
        <article className="glass-card-static admin-kpi-card"><div className="admin-kpi-icon"><Mail size={20} /></div><div><span>Verifikasi email</span><strong>{data.emailVerified ? 'Terverifikasi' : 'Belum'}</strong><small>{formatDate(data.emailVerified) || 'Perlu verifikasi'}</small></div></article>
        <article className="glass-card-static admin-kpi-card"><div className="admin-kpi-icon"><KeyRound size={20} /></div><div><span>2FA</span><strong>{data.twoFactorEnabled ? 'Aktif' : 'Nonaktif'}</strong><small>Status autentikasi dua faktor</small></div></article>
        <article className="glass-card-static admin-kpi-card"><div className="admin-kpi-icon"><Laptop size={20} /></div><div><span>Perangkat aktif</span><strong>{data.activeDeviceCount}</strong><small>Web dan mobile</small></div></article>
      </section>

      <section className="admin-detail-grid">
        <article className="glass-card-static admin-section-card">
          <div className="admin-section-heading"><div><Laptop size={18} /><h2>Perangkat aktif</h2></div></div>
          {data.activeDevices.length ? <div className="admin-list-stack">{data.activeDevices.map((device) => <div key={device.id}><span>{device.mobileAuthSession ? <Smartphone size={18} /> : <Laptop size={18} />}<span><strong>{device.deviceLabel}</strong><small>Aktif {formatDate(device.lastActiveAt)} · sejak {formatDate(device.createdAt)}</small></span></span><CheckCircle2 size={17} className="admin-good-icon" /></div>)}</div> : <p className="admin-note">Tidak ada perangkat aktif.</p>}
        </article>
        <article className="glass-card-static admin-section-card">
          <div className="admin-section-heading"><div><ShieldCheck size={18} /><h2>Tindakan aman</h2></div></div>
          {!data.emailVerified ? <button className="btn btn-secondary" disabled={Boolean(action)} onClick={resend}><Mail size={16} /> {action === 'resend' ? 'Mengirim...' : 'Kirim ulang verifikasi'}</button> : <p className="admin-note">Email sudah terverifikasi.</p>}
          <div className="admin-danger-zone">
            <label className="form-group"><span>Alasan paksa logout</span><textarea className="form-input" rows={3} minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: perangkat hilang atau aktivitas mencurigakan" disabled={!data.canForceLogout} /></label>
            <button className="btn btn-danger" disabled={!data.canForceLogout || reason.trim().length < 5 || Boolean(action)} onClick={forceLogout}><LogOut size={16} /> {action === 'logout' ? 'Mencabut sesi...' : 'Paksa logout semua perangkat'}</button>
            {!data.canForceLogout ? <small>Super admin tidak dapat memaksa logout akun sendiri.</small> : null}
          </div>
        </article>
      </section>
    </div>
  );
}
