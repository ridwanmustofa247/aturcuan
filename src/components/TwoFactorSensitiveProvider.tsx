'use client';

import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { Mail, ShieldCheck, X } from 'lucide-react';
import { TWO_FACTOR_SENSITIVE_REQUIRED } from '@/lib/two-factor-constants';

type GuardedFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type TwoFactorSensitiveContextValue = {
  guardedFetch: GuardedFetch;
};

const TwoFactorSensitiveContext = createContext<TwoFactorSensitiveContextValue | null>(null);

export function useGuardedFetch(): GuardedFetch {
  const ctx = useContext(TwoFactorSensitiveContext);
  if (!ctx) {
    return (input, init) => fetch(input, init);
  }
  return ctx.guardedFetch;
}

export default function TwoFactorSensitiveProvider({ children }: { children: React.ReactNode }) {
  const { update } = useSession();
  const [open, setOpen] = useState(false);
  const [otp, setOtp] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const resolverRef = useRef<{
    resolve: (ok: boolean) => void;
  } | null>(null);

  const closeModal = (ok: boolean) => {
    setOpen(false);
    setOtp('');
    setError('');
    setMessage('');
    setLoading(false);
    resolverRef.current?.resolve(ok);
    resolverRef.current = null;
  };

  const requestSensitiveGrant = useCallback(async () => {
    setOpen(true);
    setOtp('');
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await fetch('/api/profile/two-factor/confirm-sensitive', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Gagal mengirim kode verifikasi');
      } else {
        setMessage(data.message || 'Kode verifikasi telah dikirim ke email Anda');
      }
    } catch {
      setError('Gagal mengirim kode verifikasi');
    } finally {
      setLoading(false);
    }

    return new Promise<boolean>((resolve) => {
      resolverRef.current = { resolve };
    });
  }, []);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/profile/two-factor/confirm-sensitive', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: otp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Kode verifikasi tidak valid');
        setLoading(false);
        return;
      }
      // Sensitive grant is DB-backed (checked server-side per request); no client JWT claim needed.
      await update({});
      closeModal(true);
    } catch {
      setError('Gagal memverifikasi kode');
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/profile/two-factor/confirm-sensitive', { method: 'POST' });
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

  const guardedFetch = useCallback<GuardedFetch>(
    async (input, init) => {
      const res = await fetch(input, init);
      if (res.status !== 403) return res;

      const clone = res.clone();
      const data = await clone.json().catch(() => ({}));
      if (data.code !== TWO_FACTOR_SENSITIVE_REQUIRED) return res;

      const ok = await requestSensitiveGrant();
      if (!ok) return res;

      return fetch(input, init);
    },
    [requestSensitiveGrant]
  );

  return (
    <TwoFactorSensitiveContext.Provider value={{ guardedFetch }}>
      {children}
      {open && (
        <div className="modal-overlay" onClick={() => closeModal(false)}>
          <div className="modal-content" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Konfirmasi 2 Langkah</h2>
              <button type="button" className="btn-ghost" onClick={() => closeModal(false)} aria-label="Tutup">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleVerify}>
              <div className="modal-body">
                <p style={{ margin: '0 0 14px', color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.55 }}>
                  Aksi ini memerlukan kode verifikasi dari email Anda.
                </p>
                {error && <div className="alert alert-danger">{error}</div>}
                {message && <div className="alert alert-success">{message}</div>}
                <div className="form-group">
                  <label className="form-label" htmlFor="sensitive-2fa-otp">
                    Kode verifikasi (6 digit)
                  </label>
                  <input
                    id="sensitive-2fa-otp"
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
              </div>
              <div className="modal-footer" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="btn btn-secondary" disabled={loading} onClick={handleResend}>
                  <Mail size={16} /> Kirim ulang
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => closeModal(false)}>
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={loading || otp.length !== 6}>
                  <ShieldCheck size={16} /> {loading ? 'Memverifikasi...' : 'Konfirmasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </TwoFactorSensitiveContext.Provider>
  );
}
