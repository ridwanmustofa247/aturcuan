'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { KeyRound, Mail, ShieldCheck } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';

type Step = 'email' | 'code' | 'password';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get('email') || '';

  const [step, setStep] = useState<Step>(initialEmail ? 'code' : 'email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const subtitle =
    step === 'email'
      ? 'Masukkan email untuk menerima kode verifikasi'
      : step === 'code'
        ? 'Masukkan kode verifikasi yang dikirim ke email Anda'
        : 'Buat password baru untuk akun Anda';

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mengirim kode verifikasi');
        return;
      }
      setMessage(data.message || 'Kode verifikasi telah dikirim');
      setCode('');
      setStep('code');
    } catch {
      setError('Gagal mengirim kode verifikasi');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    try {
      const res = await fetch('/api/auth/verify-reset-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Kode verifikasi tidak valid');
        return;
      }
      setMessage('Silakan buat password baru.');
      setStep('password');
    } catch {
      setError('Gagal memverifikasi kode');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setMessage('');

    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak cocok');
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, code, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mengubah password');
        return;
      }
      setMessage(data.message || 'Password berhasil diubah');
      setTimeout(() => router.push('/login'), 1500);
    } catch {
      setError('Gagal mengubah password');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mengirim ulang kode');
        return;
      }
      setCode('');
      setMessage(data.message || 'Kode verifikasi telah dikirim ulang');
      if (step === 'password') setStep('code');
    } catch {
      setError('Gagal mengirim ulang kode');
    } finally {
      setLoading(false);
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

        <h1>Reset Password</h1>
        <p className="auth-subtitle">{subtitle}</p>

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

        {step === 'email' && (
          <form className="auth-form" onSubmit={handleSendCode}>
            <div className="form-group">
              <label className="form-label" htmlFor="forgot-email">
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              <Mail size={18} />
              {loading ? 'Mengirim...' : 'Kirim Kode Verifikasi'}
            </button>
          </form>
        )}

        {step === 'code' && (
          <form className="auth-form" onSubmit={handleVerifyCode}>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input className="form-input" type="email" value={email} disabled />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="reset-code">
                Kode verifikasi (6 digit)
              </label>
              <input
                id="reset-code"
                type="text"
                className="form-input"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
                autoFocus
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              <ShieldCheck size={18} />
              {loading ? 'Memverifikasi...' : 'Verifikasi Kode'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%' }}
              disabled={loading}
              onClick={handleResendCode}
            >
              Kirim ulang kode
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ width: '100%' }}
              disabled={loading}
              onClick={() => {
                setStep('email');
                setError('');
                setMessage('');
              }}
            >
              Ubah email
            </button>
          </form>
        )}

        {step === 'password' && (
          <form className="auth-form" onSubmit={handleResetPassword}>
            <div className="form-group">
              <label className="form-label">Email</label>
              <input className="form-input" type="email" value={email} disabled />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="reset-password">
                Password baru
              </label>
              <input
                id="reset-password"
                type="password"
                className="form-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                minLength={8}
                required
                autoFocus
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="reset-confirm">
                Konfirmasi password baru
              </label>
              <input
                id="reset-confirm"
                type="password"
                className="form-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi password baru"
                minLength={8}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
              <KeyRound size={18} />
              {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
            </button>
          </form>
        )}

        <div className="auth-footer">
          <Link href="/login">Kembali ke halaman masuk</Link>
        </div>
      </div>
    </div>
  );
}
