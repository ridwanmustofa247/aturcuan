'use client';

import { useEffect, useState } from 'react';
import { useResilientSession } from '@/components/ResilientSessionProvider';
import { useRouter } from 'next/navigation';
import { Building2, User } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';
import SessionRecoveryFallback from '@/components/SessionRecoveryFallback';

type AccountType = 'INDIVIDUAL' | 'BUSINESS';

export default function OnboardingPage() {
  const { data: session, status, update, recoveryState, retrySession } = useResilientSession();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [accountType, setAccountType] = useState<AccountType>('INDIVIDUAL');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
      return;
    }

    if (status !== 'authenticated') return;

    let cancelled = false;

    const syncOnboardingState = async () => {
      const companyId = (session?.user as { companyId?: string | null } | undefined)
        ?.companyId;
      if (companyId) {
        router.replace('/dashboard');
        return;
      }

      try {
        const res = await fetch('/api/auth/onboarding');
        if (!res.ok) {
          if (!cancelled) setReady(true);
          return;
        }
        const data = await res.json();
        if (cancelled) return;

        if (!data.needsOnboarding && data.user) {
          // JWT re-syncs companyId/role/accountType from DB; only name is client-settable.
          await update({ name: data.user.name });
          router.replace('/dashboard');
          return;
        }

        if (data.user?.name) setName(data.user.name);
        else if (session?.user?.name) setName(session.user.name);
        setReady(true);
      } catch {
        if (!cancelled) {
          if (session?.user?.name) setName(session.user.name);
          setReady(true);
        }
      }
    };

    syncOnboardingState();
    return () => {
      cancelled = true;
    };
  }, [status, session, router, update]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');

    try {
      const res = await fetch('/api/auth/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountType,
          name,
          companyName: accountType === 'BUSINESS' ? companyName : undefined,
          phone,
          address,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal menyelesaikan pendaftaran');
        return;
      }

      // Onboarding sets activeCompanyId in DB; JWT re-syncs companyId/role/accountType from there.
      await update({ name: data.user.name });

      router.replace('/dashboard');
      router.refresh();
    } catch {
      setError('Gagal menyelesaikan pendaftaran');
    } finally {
      setSaving(false);
    }
  };

  if (recoveryState === 'unavailable') {
    return <SessionRecoveryFallback onRetry={retrySession} />;
  }

  if (status === 'loading' || (status === 'authenticated' && !ready)) {
    return (
      <div className="auth-page">
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <BrandLogo size={48} style={{ animation: 'pulse 1.5s infinite' }} variant="mark" />
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') return null;

  return (
    <div className="auth-page">
      <div className="auth-theme-toggle">
        <ThemeToggle compact />
      </div>

      <div className="auth-card glass-card-static onboarding-card">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 20 }}>
          <BrandLogo size={40} />
        </div>

        <h1>Lengkapi Profil Anda</h1>
        <p className="auth-subtitle">
          Satu langkah lagi sebelum mulai mengatur keuangan di AturCuan
        </p>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: 20 }}>
            {error}
          </div>
        )}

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
                  <span>Keuangan pribadi & usaha kecil</span>
                </div>
              </button>
              <button
                type="button"
                className={`account-type-card ${accountType === 'BUSINESS' ? 'active' : ''}`}
                onClick={() => {
                  setAccountType('BUSINESS');
                  setError('');
                }}
              >
                <Building2 size={22} />
                <div>
                  <strong>Bisnis</strong>
                  <span>Perusahaan atau UMKM</span>
                </div>
              </button>
            </div>
            <p
              style={{
                margin: '8px 0 0',
                fontSize: '0.8rem',
                color: 'var(--text-tertiary)',
                lineHeight: 1.4,
              }}
            >
              Pilih sesuai kebutuhan. Keduanya bisa dipakai dari plan Free; fitur Pro (invoice,
              gaji, dll.) bisa diaktifkan nanti.
            </p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="onboarding-name">
              Nama lengkap
            </label>
            <input
              id="onboarding-name"
              className="form-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Budi Santoso"
              required
              minLength={2}
            />
          </div>

          {accountType === 'BUSINESS' && (
            <div className="form-group">
              <label className="form-label" htmlFor="onboarding-company">
                Nama perusahaan
              </label>
              <input
                id="onboarding-company"
                className="form-input"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="PT Usaha Maju Bersama"
                required
                minLength={2}
              />
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="onboarding-phone">
              No. telepon <span style={{ color: 'var(--text-tertiary)', fontWeight: 400 }}>(opsional)</span>
            </label>
            <input
              id="onboarding-phone"
              type="tel"
              className="form-input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="08xxxxxxxxxx"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="onboarding-address">
              Alamat <span style={{ color: 'var(--text-tertiary)', fontWeight: 400 }}>(opsional)</span>
            </label>
            <textarea
              id="onboarding-address"
              className="form-input"
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat kantor atau domisili"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', marginTop: 8 }}
            disabled={saving}
          >
            {saving ? 'Menyimpan...' : 'Mulai gunakan AturCuan'}
          </button>
        </form>
      </div>
    </div>
  );
}
