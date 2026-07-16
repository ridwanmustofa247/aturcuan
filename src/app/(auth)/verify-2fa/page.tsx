'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { Mail, ShieldCheck } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import LandingThemeFab from '@/components/LandingThemeFab';

export default function VerifyTwoFactorPage() {
  const { data: session, status, update } = useSession();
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
      // JWT re-syncs twoFactorVerified from DB (twoFactorVerifiedAt set by the API above).
      await update({});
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

  if (status === 'loading') {
    return (
      <div className="auth-page">
        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 80 }}>
          <BrandLogo size={40} style={{ animation: 'pulse 1.5s infinite' }} />
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <LandingThemeFab />
      <div className="auth-card glass-card-static">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 24 }}>
          <BrandLogo size={48} />
        </div>
        <h1>Verifikasi 2 Langkah</h1>
        <p className="auth-subtitle">
          Masukkan kode 6 digit yang dikirim ke {email || 'email Anda'}
        </p>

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
      </div>
    </div>
  );
}
