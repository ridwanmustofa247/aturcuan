'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Building2, User } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import BrandLogo from '@/components/BrandLogo';
import GoogleSignInButton from '@/components/GoogleSignInButton';

type AccountType = 'INDIVIDUAL' | 'BUSINESS';

export default function RegisterPage() {
  const router = useRouter();
  const [accountType, setAccountType] = useState<AccountType>('INDIVIDUAL');
  const [formData, setFormData] = useState({
    name: '',
    companyName: '',
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...formData,
          accountType,
          companyName: accountType === 'BUSINESS' ? formData.companyName : undefined,
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await res.json()
        : null;

      if (!res.ok) {
        const errMsg = data?.error || 'Server sedang mengalami kendala. Silakan coba lagi.';
        if (data?.requiresVerification && data?.email) {
          router.push(`/verify-email?email=${encodeURIComponent(data.email)}`);
          return;
        }
        throw new Error(errMsg);
      }

      router.push(`/verify-email?email=${encodeURIComponent(formData.email)}`);
    } catch (err: any) {
      setError(err.message || 'Terjadi kesalahan yang tidak terduga');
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

        <h1>Daftar AturCuan</h1>
        <p className="auth-subtitle">Buat akun dan mulai kelola keuangan Anda</p>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: '20px' }}>
            {error}
          </div>
        )}

        <GoogleSignInButton label="Daftar dengan Google" />

        <div className="auth-divider">atau daftar dengan email</div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Tipe akun</label>
            <div className="account-type-grid">
              <button
                type="button"
                className={`account-type-card ${accountType === 'INDIVIDUAL' ? 'active' : ''}`}
                onClick={() => setAccountType('INDIVIDUAL')}
              >
                <User size={22} />
                <div>
                  <strong>Individu</strong>
                  <span>Keuangan pribadi</span>
                </div>
              </button>
              <button
                type="button"
                className={`account-type-card ${accountType === 'BUSINESS' ? 'active' : ''}`}
                onClick={() => setAccountType('BUSINESS')}
              >
                <Building2 size={22} />
                <div>
                  <strong>Perusahaan</strong>
                  <span>UMKM & bisnis</span>
                </div>
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="name">Nama Lengkap</label>
            <input
              id="name"
              type="text"
              className="form-input"
              value={formData.name}
              onChange={handleChange}
              placeholder="Budi Santoso"
              required
            />
          </div>

          {accountType === 'BUSINESS' && (
            <div className="form-group">
              <label className="form-label" htmlFor="companyName">Nama Perusahaan</label>
              <input
                id="companyName"
                type="text"
                className="form-input"
                value={formData.companyName}
                onChange={handleChange}
                placeholder="PT Usaha Maju Bersama"
                required
                minLength={2}
              />
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              className="form-input"
              value={formData.email}
              onChange={handleChange}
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
              value={formData.password}
              onChange={handleChange}
              placeholder="Minimal 8 karakter"
              minLength={8}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: '8px' }}
            disabled={isLoading}
          >
            {isLoading ? 'Memproses...' : 'Daftar Sekarang'}
          </button>
        </form>

        <div className="auth-footer">
          Sudah punya akun? <Link href="/login">Masuk</Link>
        </div>
      </div>
    </div>
  );
}
