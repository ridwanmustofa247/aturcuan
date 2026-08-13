'use client';

import { useEffect, useRef, useState } from 'react';
import { useResilientSession } from '@/components/ResilientSessionProvider';
import { useRouter } from 'next/navigation';
import { Mail, ShieldCheck } from 'lucide-react';
import AuthShell from '@/components/AuthShell';
import SessionRecoveryFallback from '@/components/SessionRecoveryFallback';

export default function VerifyTwoFactorPage() {
  const { data: session, status, update, recoveryState, retrySession } = useResilientSession();
  const router = useRouter();
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const sentRef = useRef(false);

  const twoFactorEnabled = Boolean((session?.user as { twoFactorEnabled?: boolean } | undefined)?.twoFactorEnabled);
  const twoFactorVerified = (session?.user as { twoFactorVerified?: boolean } | undefined)?.twoFactorVerified;
  const email = session?.user?.email || '';

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
      return;
    }
    if (status === 'authenticated' && (!twoFactorEnabled || twoFactorVerified !== false)) {
      router.replace('/dashboard');
    }
  }, [status, twoFactorEnabled, twoFactorVerified, router]);

  useEffect(() => {
    if (status !== 'authenticated' || !twoFactorEnabled || twoFactorVerified !== false) return;
    if (sentRef.current) return;
    sentRef.current = true;

    (async () => {
      try {
        const res = await fetch('/api/auth/2fa/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || 'Gagal mengirim kode verifikasi');
          return;
        }
        setMessage(data.message || 'Kode verifikasi telah dikirim ke email Anda');
      } catch {
        setError('Gagal mengirim kode verifikasi');
      }
    })();
  }, [status, twoFactorEnabled, twoFactorVerified]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/auth/2fa/send', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: otp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Kode verifikasi tidak valid');
        return;
      }
      if (typeof data.sessionProof !== 'string') {
        setError('Bukti verifikasi sesi tidak tersedia. Silakan coba lagi.');
        return;
      }
      await update({ twoFactorProof: data.sessionProof });
      router.replace('/dashboard');
      router.refresh();
    } catch {
      setError('Gagal memverifikasi kode');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/auth/2fa/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mengirim ulang kode');
        return;
      }
      setOtp('');
      setMessage(data.message || 'Kode verifikasi telah dikirim ulang');
    } catch {
      setError('Gagal mengirim ulang kode');
    } finally {
      setLoading(false);
    }
  };

  if (recoveryState === 'unavailable') {
    return <SessionRecoveryFallback onRetry={retrySession} />;
  }

  if (status === 'loading') {
    return (
      <AuthShell title="Verifikasi 2 Langkah" subtitle="Memuat sesi...">
        <p style={{ color: 'var(--text-muted)', margin: 0 }}>Mohon tunggu sebentar.</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Verifikasi 2 Langkah"
      subtitle={`Masukkan kode 6 digit yang dikirim ke ${email || 'email Anda'}`}
    >
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {message && (
        <div className="alert alert-success" style={{ marginBottom: 16 }}>
          {message}
        </div>
      )}

      <form className="auth-form" onSubmit={handleVerify}>
        <div className="form-group">
          <label className="form-label" htmlFor="verify-2fa-otp">
            Kode verifikasi
          </label>
          <input
            id="verify-2fa-otp"
            type="text"
            className="form-input"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="123456"
            inputMode="numeric"
            pattern="[0-9]{6}"
            required
            autoFocus
          />
        </div>
        <button
          type="submit"
          className="btn btn-primary"
          style={{ width: '100%' }}
          disabled={loading || otp.length !== 6}
        >
          <ShieldCheck size={18} />
          {loading ? 'Memverifikasi...' : 'Verifikasi'}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%' }}
          disabled={loading}
          onClick={handleResend}
        >
          <Mail size={18} /> Kirim ulang kode
        </button>
      </form>
    </AuthShell>
  );
}
