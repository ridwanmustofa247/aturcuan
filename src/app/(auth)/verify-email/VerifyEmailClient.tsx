'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, CheckCircle, AlertTriangle } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';

export default function VerifyEmailPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const emailParam = searchParams.get('email');

  const [email, setEmail] = useState(emailParam || '');
  const [status, setStatus] = useState<'pending' | 'verifying' | 'success' | 'error'>(
    token ? 'verifying' : 'pending'
  );
  const [message, setMessage] = useState('');
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (emailParam) setEmail(emailParam);
  }, [emailParam]);

  useEffect(() => {
    if (!token) return;

    const verify = async () => {
      try {
        const res = await fetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStatus('error');
          setMessage(data.error || 'Gagal memverifikasi email');
          return;
        }
        setStatus('success');
        setMessage('Email Anda berhasil diverifikasi. Sekarang Anda bisa masuk.');
        if (data.email) setEmail(data.email);
      } catch {
        setStatus('error');
        setMessage('Gagal memverifikasi email. Silakan coba lagi.');
      }
    };

    verify();
  }, [token]);

  const handleResend = async () => {
    if (!email.trim()) {
      setMessage('Masukkan email Anda terlebih dahulu');
      setStatus('error');
      return;
    }

    setResending(true);
    setResent(false);
    setMessage('');
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus('error');
        setMessage(data.error || 'Gagal mengirim ulang email verifikasi');
        return;
      }
      setStatus('pending');
      setResent(true);
      setMessage(data.message || 'Email verifikasi telah dikirim ulang');
    } catch {
      setStatus('error');
      setMessage('Gagal mengirim ulang email verifikasi');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-theme-toggle">
        <ThemeToggle compact />
      </div>

      <div className="auth-card glass-card-static">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
          <BrandLogo size={48} />
        </div>

        {status === 'verifying' && (
          <>
            <h1>Memverifikasi Email</h1>
            <p className="auth-subtitle">Mohon tunggu sebentar...</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <CheckCircle size={48} style={{ color: 'var(--emerald)' }} />
            </div>
            <h1>Email Terverifikasi</h1>
            <p className="auth-subtitle">{message}</p>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 16 }}
              onClick={() => router.push('/login')}
            >
              Masuk ke AturCuan
            </button>
          </>
        )}

        {(status === 'pending' || (status === 'error' && !token)) && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <Mail size={48} style={{ color: 'var(--blue)' }} />
            </div>
            <h1>Verifikasi Email</h1>
            <p className="auth-subtitle">
              Kami telah mengirim link verifikasi ke email Anda. Buka link tersebut untuk mengaktifkan akun.
            </p>

            {message && (
              <div
                className={`alert ${status === 'error' ? 'alert-danger' : 'alert-success'}`}
                style={{ marginBottom: 16 }}
              >
                {message}
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="verify-email">
                Email
              </label>
              <input
                id="verify-email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
              />
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={handleResend}
              disabled={resending}
            >
              {resending ? 'Mengirim...' : resent ? 'Kirim Ulang Lagi' : 'Kirim Ulang Email Verifikasi'}
            </button>
          </>
        )}

        {status === 'error' && token && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
              <AlertTriangle size={48} style={{ color: 'var(--rose)' }} />
            </div>
            <h1>Verifikasi Gagal</h1>
            <p className="auth-subtitle">{message}</p>

            <div className="form-group" style={{ marginTop: 20 }}>
              <label className="form-label" htmlFor="verify-email-retry">
                Email
              </label>
              <input
                id="verify-email-retry"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
              />
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={handleResend}
              disabled={resending}
            >
              {resending ? 'Mengirim...' : 'Kirim Ulang Email Verifikasi'}
            </button>
          </>
        )}

        <div className="auth-footer">
          <Link href="/login">Kembali ke halaman masuk</Link>
        </div>
      </div>
    </div>
  );
}
