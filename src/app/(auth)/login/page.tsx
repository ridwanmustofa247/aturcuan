'use client';

import { useEffect, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import BrandLogo from '@/components/BrandLogo';
import GoogleSignInButton from '@/components/GoogleSignInButton';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get('error');
    if (authError === 'OAuthAccountNotLinked') {
      setError('Email sudah terdaftar dengan metode lain. Gunakan email dan password.');
    } else if (authError) {
      setError('Gagal masuk dengan Google. Silakan coba lagi.');
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const res = await signIn('credentials', {
        email,
        password,
        redirect: false,
      });

      if (res?.error) {
        setError(res.error);
        setIsLoading(false);
      } else {
        router.push('/dashboard');
        router.refresh();
      }
    } catch (err) {
      setError('Terjadi kesalahan yang tidak terduga');
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-theme-toggle">
        <ThemeToggle compact />
      </div>
      <div className="auth-card glass-card-static">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '24px' }}>
          <BrandLogo size={48} />
        </div>
        
        <h1>Masuk ke AturCuan</h1>
        <p className="auth-subtitle">Kelola keuangan bisnis Anda</p>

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

        <GoogleSignInButton label="Masuk dengan Google" />

        <div className="auth-divider">atau</div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="email">Email</label>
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
            <label className="form-label" htmlFor="password">Password</label>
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
      </div>
    </div>
  );
}
