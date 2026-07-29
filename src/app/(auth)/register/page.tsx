'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import AuthShell from '@/components/AuthShell';
import GoogleSignInButton from '@/components/GoogleSignInButton';
import { getPasswordPolicyError, getPasswordStrength, PASSWORD_MIN_LENGTH } from '@/lib/password-policy';

const STRENGTH_META = {
  weak: { color: 'var(--rose)', width: '33%' },
  medium: { color: 'var(--amber, #f59e0b)', width: '66%' },
  strong: { color: 'var(--emerald)', width: '100%' },
} as const;

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <AuthShell
          title="Daftar AturCuan"
          subtitle="Menyiapkan formulir pendaftaran..."
        >
          <div className="admin-empty">Memuat...</div>
        </AuthShell>
      }
    >
      <RegisterForm />
    </Suspense>
  );
}

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const adminInviteToken = searchParams.get('adminInvite')?.trim() || '';
  const invitedEmail = searchParams.get('email')?.trim().toLowerCase() || '';
  const hasAdminInvitation = Boolean(adminInviteToken);
  const [formData, setFormData] = useState({
    name: '',
    email: invitedEmail,
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const passwordStrength = getPasswordStrength(formData.password);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    if (formData.password !== formData.confirmPassword) {
      setError('Konfirmasi password tidak cocok');
      setIsLoading(false);
      return;
    }

    const passwordError = getPasswordPolicyError(formData.password);
    if (passwordError) {
      setError(passwordError);
      setIsLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: formData.name,
          email: formData.email,
          password: formData.password,
          confirmPassword: formData.confirmPassword,
          accountType: 'INDIVIDUAL',
          adminInviteToken,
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
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Terjadi kesalahan yang tidak terduga'
      );
      setIsLoading(false);
    }
  };

  return (
    <AuthShell
      title={hasAdminInvitation ? 'Terima Undangan Admin' : 'Daftar AturCuan'}
      subtitle={
        hasAdminInvitation
          ? 'Buat akun untuk bergabung dengan Tim Admin AturCuan'
          : 'Buat akun dan mulai kelola keuangan usaha atau pribadi'
      }
    >
      {error && (
        <div className="alert alert-danger" style={{ marginBottom: '20px' }}>
          {error}
        </div>
      )}

      {hasAdminInvitation ? (
        <div className="alert alert-info" style={{ marginBottom: '20px' }}>
          Anda membuka undangan Tim Admin. Daftar menggunakan email yang tercantum
          pada undangan agar role dapat diberikan otomatis.
        </div>
      ) : (
        <>
          <GoogleSignInButton label="Daftar dengan Google" />

          <div className="auth-divider">atau daftar dengan email</div>
        </>
      )}

      <form className="auth-form" onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label" htmlFor="name">
            Nama Lengkap
          </label>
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

        <div className="form-group">
          <label className="form-label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            className="form-input"
            value={formData.email}
            onChange={handleChange}
            placeholder="nama@email.com"
            readOnly={hasAdminInvitation}
            required
          />
          {hasAdminInvitation ? (
            <small className="admin-cell-sub">
              Email dikunci sesuai penerima undangan.
            </small>
          ) : null}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            type="password"
            className="form-input"
            value={formData.password}
            onChange={handleChange}
            placeholder="Min. 8 karakter"
            minLength={8}
            required
            autoComplete="new-password"
          />
          {passwordStrength && (
            <div style={{ marginTop: 8 }}>
              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: 'var(--border)',
                  overflow: 'hidden',
                }}
                aria-hidden
              >
                <div
                  style={{
                    height: '100%',
                    width: STRENGTH_META[passwordStrength.level].width,
                    background: STRENGTH_META[passwordStrength.level].color,
                    borderRadius: 999,
                    transition: 'width 0.2s ease, background 0.2s ease',
                  }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginTop: 6,
                  gap: 8,
                }}
              >
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    color: STRENGTH_META[passwordStrength.level].color,
                  }}
                >
                  Kekuatan: {passwordStrength.label}
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Lemah · Medium · Kuat
                </span>
              </div>
              <ul
                style={{
                  listStyle: 'none',
                  margin: '10px 0 0',
                  padding: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {(
                  [
                    { key: 'minLength', label: `Minimal ${PASSWORD_MIN_LENGTH} karakter`, ok: passwordStrength.checks.minLength },
                    { key: 'uppercase', label: 'Huruf kapital (A–Z)', ok: passwordStrength.checks.uppercase },
                    { key: 'number', label: 'Angka (0–9)', ok: passwordStrength.checks.number },
                    { key: 'special', label: 'Karakter khusus (!@#$%)', ok: passwordStrength.checks.special },
                  ] as const
                ).map((item) => (
                  <li
                    key={item.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: '0.75rem',
                      color: item.ok ? 'var(--emerald)' : 'var(--text-muted)',
                      transition: 'color 0.15s ease',
                    }}
                  >
                    <span
                      aria-hidden
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: '50%',
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 10,
                        fontWeight: 700,
                        lineHeight: 1,
                        border: `1.5px solid ${item.ok ? 'var(--emerald)' : 'var(--border)'}`,
                        background: item.ok ? 'color-mix(in srgb, var(--emerald) 18%, transparent)' : 'transparent',
                        color: item.ok ? 'var(--emerald)' : 'var(--text-muted)',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {item.ok ? '✓' : ''}
                    </span>
                    {item.label}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 6, marginBottom: 0 }}>
            Lengkapi semua indikator di atas agar password valid.
          </p>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="confirmPassword">
            Konfirmasi Password
          </label>
          <input
            id="confirmPassword"
            type="password"
            className="form-input"
            value={formData.confirmPassword}
            onChange={handleChange}
            placeholder="Ulangi password"
            minLength={8}
            required
            autoComplete="new-password"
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
    </AuthShell>
  );
}
