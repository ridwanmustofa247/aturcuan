'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle, Wallet, PieChart } from 'lucide-react';
import CurrencyInput from '@/components/CurrencyInput';

type SetupStatus = {
  accountCount: number;
  pocketCount: number;
  needsAccount: boolean;
  needsPocket: boolean;
  isComplete: boolean;
};

type AccountOption = { id: string; name: string; color: string };

export default function SetupPage() {
  const router = useRouter();
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [accForm, setAccForm] = useState({
    name: '',
    type: 'CASH',
    initialBalance: '0',
    color: '#10b981',
  });

  const [pocketForm, setPocketForm] = useState({
    name: '',
    color: '#3b82f6',
    accountId: '',
  });

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const [setupRes, accRes] = await Promise.all([
        fetch('/api/setup'),
        fetch('/api/accounts'),
      ]);
      if (setupRes.ok) {
        const data: SetupStatus = await setupRes.json();
        setStatus(data);
        if (data.isComplete) {
          router.replace('/dashboard');
          return;
        }
      }
      if (accRes.ok) {
        const list = await accRes.json();
        setAccounts(list);
        if (list.length > 0 && !pocketForm.accountId) {
          setPocketForm((p) => ({ ...p, accountId: list[0].id }));
        }
      }
    } catch {
      setError('Gagal memuat status setup');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accForm),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Gagal membuat rekening');
        return;
      }
      setAccForm({ name: '', type: 'CASH', initialBalance: '0', color: '#10b981' });
      await refresh();
    } catch {
      setError('Gagal membuat rekening');
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePocket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/allocation-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: pocketForm.name,
          color: pocketForm.color,
          accountId: pocketForm.accountId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Gagal membuat kantong');
        return;
      }
      router.replace('/dashboard');
    } catch {
      setError('Gagal membuat kantong');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !status) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Memuat setup...</div>;
  }

  const step = status.needsAccount ? 1 : 2;

  return (
    <div style={{ maxWidth: '520px', margin: '40px auto', padding: '0 16px' }}>
      <h1 className="page-title" style={{ marginBottom: '8px' }}>
        Setup awal
      </h1>
      <p className="page-subtitle" style={{ marginBottom: '24px' }}>
        Buat rekening dulu, lalu buat kantong dan kaitkan ke rekening. Saldo rekening akan langsung
        terlihat di kantong tertaut.
      </p>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '24px' }}>
        <div
          style={{
            flex: 1,
            padding: '12px',
            borderRadius: '8px',
            background: step >= 1 ? 'var(--bg-secondary)' : 'transparent',
            border: `1px solid ${step === 1 ? 'var(--blue)' : 'var(--border)'}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
            <Wallet size={16} /> Rekening
            {!status.needsAccount && <CheckCircle size={14} color="var(--emerald)" />}
          </div>
        </div>
        <div
          style={{
            flex: 1,
            padding: '12px',
            borderRadius: '8px',
            background: step >= 2 ? 'var(--bg-secondary)' : 'transparent',
            border: `1px solid ${step === 2 ? 'var(--blue)' : 'var(--border)'}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
            <PieChart size={16} /> Kantong
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {status.needsAccount ? (
        <form onSubmit={handleCreateAccount} className="glass-card" style={{ padding: '20px' }}>
          <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>1. Buat rekening pertama</h2>
          <div className="form-group">
            <label className="form-label">Nama rekening</label>
            <input
              className="form-input"
              value={accForm.name}
              onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
              placeholder="Mis. SeaBank, Kas"
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Tipe</label>
            <select
              className="form-select"
              value={accForm.type}
              onChange={(e) => setAccForm({ ...accForm, type: e.target.value })}
            >
              <option value="CASH">Kas</option>
              <option value="BANK">Bank</option>
              <option value="EWALLET">E-Wallet</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Saldo awal (Rp)</label>
            <CurrencyInput
              className="form-input"
              value={accForm.initialBalance}
              onValueChange={(initialBalance) =>
                setAccForm({ ...accForm, initialBalance: initialBalance || '0' })
              }
              placeholder="0"
            />
            <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Saldo awal langsung terlihat di kantong setelah dikaitkan.
            </p>
          </div>
          <div className="form-group">
            <label className="form-label">Warna</label>
            <input
              type="color"
              className="form-input"
              value={accForm.color}
              onChange={(e) => setAccForm({ ...accForm, color: e.target.value })}
              style={{ height: '44px', padding: '4px' }}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving} style={{ width: '100%' }}>
            {saving ? 'Menyimpan...' : 'Simpan rekening'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleCreatePocket} className="glass-card" style={{ padding: '20px' }}>
          <h2 style={{ marginTop: 0, fontSize: '1.1rem' }}>2. Buat kantong pertama</h2>
          <div className="form-group">
            <label className="form-label">Nama kantong</label>
            <input
              className="form-input"
              value={pocketForm.name}
              onChange={(e) => setPocketForm({ ...pocketForm, name: e.target.value })}
              placeholder="Mis. Operasional"
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Kaitkan ke rekening</label>
            <select
              className="form-select"
              value={pocketForm.accountId}
              onChange={(e) => setPocketForm({ ...pocketForm, accountId: e.target.value })}
              required
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Kantong pertama pada rekening ini otomatis porsi tampilan 100%.
            </p>
          </div>
          <div className="form-group">
            <label className="form-label">Warna</label>
            <input
              type="color"
              className="form-input"
              value={pocketForm.color}
              onChange={(e) => setPocketForm({ ...pocketForm, color: e.target.value })}
              style={{ height: '44px', padding: '4px' }}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving} style={{ width: '100%' }}>
            {saving ? 'Menyimpan...' : 'Simpan kantong & mulai'}
          </button>
        </form>
      )}
    </div>
  );
}
