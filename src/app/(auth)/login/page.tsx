'use client';

import { useEffect, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ShieldCheck, Mail } from 'lucide-react';
import AuthShell from '@/components/AuthShell';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import { TWO_FACTOR_REQUIRED } from '@/lib/two-factor-constants';
import { safeInternalRedirectPath } from '@/lib/safe-redirect';
import { clearPwaLogoutMarker } from '@/lib/pwa-handoff-client';
import { useResilientSession } from '@/components/ResilientSessionProvider';
import SessionRecoveryFallback from '@/components/SessionRecoveryFallback';

type Step = 'credentials' | 'otp';

export default function LoginPage() {
  const router = useRouter();
  const { status, recoveryState, retrySession } = useResilientSession();
  const [step, setStep] = useState<Step>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const authError = params.get('error');
      if (authError === 'OAuthAccountNotLinked') {
        setError('Email sudah terdaftar dengan metode lain. Gunakan email dan password.');
      } else if (authError) {
        setError('Gagal masuk dengan Google. Silakan coba lagi.');
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;

    const callbackUrl = new URLSearchParams(window.location.search).get('callbackUrl');
    const destination = safeInternalRedirectPath(callbackUrl);
    router.replace(destination === '/login' ? '/dashboard' : destination);
  }, [router, status]);

  const isTwoFactorRequired = (value?: string | null) =>
    Boolean(value && (value === TWO_FACTOR_REQUIRED || value.includes(TWO_FACTOR_REQUIRED)));

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');

    try {
      const checkRes = await fetch('/api/auth/2fa/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const checkData = await checkRes.json().catch(() => ({}));
      if (!checkRes.ok) {
        setError(checkData.error || 'Gagal masuk');
        setIsLoading(false);
        return;
      }

      if (checkData.requires2FA) {
        setStep('otp');
        setOtp('');
        setMessage(checkData.message || 'Kode verifikasi telah dikirim ke email Anda.');
        setIsLoading(false);
        return;
      }

      const res = await signIn('credentials', {
        email,
        password,
        redirect: false,
      });

      if (res?.error) {
        if (isTwoFactorRequired(res.error)) {
          setStep('otp');
          setOtp('');
          setMessage('Kode verifikasi telah dikirim ke email Anda.');
          setIsLoading(false);
          return;
        }
        setError(res.error);
        setIsLoading(false);
        return;
      }

      clearPwaLogoutMarker();
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Terjadi kesalahan yang tidak terduga');
      setIsLoading(false);
    }
  };

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setMessage('');

    try {
      const res = await signIn('credentials', {
        email,
        password,
        otp,
        redirect: false,
      });

      if (res?.error) {
        setError(res.error === TWO_FACTOR_REQUIRED ? 'Kode verifikasi tidak valid' : res.error);
        setIsLoading(false);
        return;
      }

      clearPwaLogoutMarker();
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Terjadi kesalahan yang tidak terduga');
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setIsLoading(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/auth/2fa/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mengirim ulang kode');
        return;
      }
      setMessage(data.message || 'Kode verifikasi telah dikirim ulang');
    } catch {
      setError('Gagal mengirim ulang kode');
    } finally {
      setIsLoading(false);
    }
  };

  if (recoveryState === 'unavailable') {
    return <SessionRecoveryFallback onRetry={retrySession} />;
  }

  if (status === 'loading' || status === 'authenticated') {
    return (
      <AuthShell
        title="Memeriksa sesi"
        subtitle={status === 'authenticated' ? 'Membuka dashboard Anda...' : 'Mohon tunggu sebentar...'}
      >
        <div className="alert alert-success">Sesi aman Anda sedang dipulihkan.</div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={step === 'otp' ? 'Verifikasi 2 Langkah' : 'Masuk ke AturCuan'}
      subtitle={
        step === 'otp'
          ? `Masukkan kode 6 digit yang dikirim ke ${email}`
          : 'Kelola keuangan usaha dan pribadi Anda'
      }
    >
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: '20px' }}>
          {error}
          {error.includes('belum diverifikasi') && (
            <div style={{ marginTop: 8 }}>
              <Link href={`/verify-email?email=${encodeURIComponent(email)}`}>
                Kirim ulang email verifikasi
              </Link>
            </div>
          )}
        </div>
      )}

      {message && (
        <div className="alert alert-success" style={{ marginBottom: '20px' }}>
          {message}
        </div>
      )}

      {step === 'credentials' ? (
        <>
          <GoogleSignInButton label="Masuk dengan Google" />

          <div className="auth-divider">atau</div>

          <form className="auth-form" onSubmit={handleCredentialsSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                type="password"
                className="form-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '8px' }}
              disabled={isLoading}
            >
              {isLoading ? 'Memproses...' : 'Masuk'}
            </button>
          </form>

          <div className="auth-footer">
            Belum punya akun? <Link href="/register">Daftar Gratis</Link>
            <div style={{ marginTop: 8 }}>
              <Link href="/forgot-password">Lupa password?</Link>
            </div>
          </div>
        </>
      ) : (
        <form className="auth-form" onSubmit={handleOtpSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-otp">
              Kode verifikasi (6 digit)
            </label>
            <input
              id="login-otp"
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
            disabled={isLoading || otp.length !== 6}
          >
            <ShieldCheck size={18} />
            {isLoading ? 'Memverifikasi...' : 'Verifikasi & Masuk'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ width: '100%' }}
            disabled={isLoading}
            onClick={handleResendOtp}
          >
            <Mail size={18} /> Kirim ulang kode
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ width: '100%' }}
            disabled={isLoading}
            onClick={() => {
              setStep('credentials');
              setOtp('');
              setError('');
              setMessage('');
            }}
          >
            Kembali
          </button>
        </form>
      )}
    </AuthShell>
  );
}
