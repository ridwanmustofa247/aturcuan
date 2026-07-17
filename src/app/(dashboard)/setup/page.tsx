'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle, Wallet, PieChart, ArrowRight, Plus } from 'lucide-react';
import CurrencyInput from '@/components/CurrencyInput';
import { formatCurrency } from '@/lib/utils';

type SetupStatus = {
  accountCount: number;
  pocketCount: number;
  needsAccount: boolean;
  needsPocket: boolean;
  isComplete: boolean;
  tutorialStep: string;
};

type AccountOption = {
  id: string;
  name: string;
  color: string;
  type?: string;
  balance?: number;
};

type PocketOption = {
  id: string;
  name: string;
  color: string;
  accountId?: string | null;
  account?: { id: string; name: string } | null;
};

type WizardStep = 'intro' | 'accounts' | 'pockets';

export default function SetupPage() {
  const router = useRouter();
  const [status, setStatus] = useState<SetupStatus | null>(null);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [pockets, setPockets] = useState<PocketOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState<WizardStep>('intro');
  const [showAccountForm, setShowAccountForm] = useState(true);
  const [showPocketForm, setShowPocketForm] = useState(true);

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

  const refresh = async (opts?: { syncWizardStep?: boolean }) => {
    setLoading(true);
    setError(null);
    try {
      const [setupRes, accRes, pocketRes] = await Promise.all([
        fetch('/api/setup'),
        fetch('/api/accounts'),
        fetch('/api/allocation-categories'),
      ]);
      if (setupRes.ok) {
        const data: SetupStatus = await setupRes.json();
        setStatus(data);
        if (data.isComplete && data.tutorialStep !== 'SETUP') {
          if (data.tutorialStep === 'DONE') {
            router.replace('/dashboard');
            return;
          }
          if (data.tutorialStep === 'ACCOUNTS') {
            router.replace('/accounts?tour=1');
            return;
          }
          if (data.tutorialStep === 'ALLOCATION') {
            router.replace('/accounts?tab=kantong&tour=1');
            return;
          }
          if (data.tutorialStep === 'CATEGORIES') {
            router.replace('/settings?tab=kategori&tour=1');
            return;
          }
        } else if (opts?.syncWizardStep) {
          // Hanya saat load pertama — jangan loncat setelah simpan rekening
          if (data.accountCount > 0 && data.pocketCount === 0) {
            setWizardStep('pockets');
          } else if (data.accountCount > 0) {
            setWizardStep('accounts');
          }
        }
      }
      if (accRes.ok) {
        const list = await accRes.json();
        setAccounts(list);
        if (list.length > 0) {
          setPocketForm((p) => ({ ...p, accountId: p.accountId || list[0].id }));
          setShowAccountForm(false);
        }
      }
      if (pocketRes.ok) {
        const list = await pocketRes.json();
        setPockets(list);
        if (list.length > 0) setShowPocketForm(false);
      }
    } catch {
      setError('Gagal memuat status setup');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh({ syncWizardStep: true });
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
      setShowAccountForm(false);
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
      setPocketForm((p) => ({ ...p, name: '', color: '#3b82f6' }));
      setShowPocketForm(false);
      await refresh();
    } catch {
      setError('Gagal membuat kantong');
    } finally {
      setSaving(false);
    }
  };

  const finishSetup = async () => {
    if (!status || status.accountCount < 1 || status.pocketCount < 1) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 'ACCOUNTS' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(data?.error || 'Gagal memulai tutorial');
        return;
      }
      router.replace('/accounts?tour=1');
    } catch {
      setError('Gagal memulai tutorial');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !status) {
    return <div style={{ padding: '40px', textAlign: 'center' }}>Memuat setup...</div>;
  }

  return (
    <div className="setup-wizard">
      <h1 className="page-title" style={{ marginBottom: 8 }}>
        Setup awal
      </h1>
      <p className="page-subtitle" style={{ marginBottom: 20 }}>
        Ikuti panduan singkat agar buku kas siap dipakai.
      </p>

      <div className="setup-wizard-steps">
        {(
          [
            { id: 'intro', label: 'Mulai' },
            { id: 'accounts', label: 'Rekening' },
            { id: 'pockets', label: 'Kantong' },
          ] as const
        ).map((s) => {
          const active = wizardStep === s.id;
          const done =
            (s.id === 'intro' && wizardStep !== 'intro') ||
            (s.id === 'accounts' && wizardStep === 'pockets');
          return (
            <div
              key={s.id}
              className={`setup-wizard-step ${active ? 'is-active' : ''} ${done ? 'is-done' : ''}`}
            >
              {done ? <CheckCircle size={14} /> : null}
              {s.label}
            </div>
          );
        })}
      </div>

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {wizardStep === 'intro' && (
        <div className="glass-card setup-wizard-card">
          <h2>Selamat datang</h2>
          <p>
            Di AturCuan, uang dicatat lewat dua konsep:
          </p>
          <ul className="setup-wizard-list">
            <li>
              <Wallet size={16} />
              <span>
                <strong>Rekening</strong> — tempat uang benar-benar ada (kas, bank, e-wallet).
              </span>
            </li>
            <li>
              <PieChart size={16} />
              <span>
                <strong>Kantong</strong> — alokasi virtual di dalam rekening (mis. kebutuhan,
                operasional, tabungan).
              </span>
            </li>
          </ul>
          <p className="setup-wizard-tip">
            Minimal satu rekening dan satu kantong. Kamu boleh menambah lebih dari satu.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => setWizardStep('accounts')}
          >
            Mulai buat rekening <ArrowRight size={16} />
          </button>
        </div>
      )}

      {wizardStep === 'accounts' && (
        <div className="glass-card setup-wizard-card">
          <h2>1. Rekening</h2>
          <p className="setup-wizard-tip">
            Buat rekening tempat saldomu tersimpan. Contoh: Kas, SeaBank, GoPay.
          </p>

          {accounts.length > 0 && (
            <ul className="setup-created-list">
              {accounts.map((a) => (
                <li key={a.id}>
                  <span
                    className="setup-color-dot"
                    style={{ background: a.color || 'var(--text-muted)' }}
                  />
                  <div>
                    <strong>{a.name}</strong>
                    <small>
                      {a.type || 'Rekening'}
                      {typeof a.balance === 'number' ? ` · ${formatCurrency(a.balance)}` : ''}
                    </small>
                  </div>
                  <CheckCircle size={16} color="var(--emerald)" />
                </li>
              ))}
            </ul>
          )}

          {showAccountForm ? (
            <form onSubmit={handleCreateAccount}>
              <div className="form-group">
                <label className="form-label">Nama rekening</label>
                <input
                  className="form-input"
                  value={accForm.name}
                  onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                  placeholder="Mis. SeaBank, Kas"
                  required
                  autoFocus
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
              </div>
              <div className="form-group">
                <label className="form-label">Warna</label>
                <input
                  type="color"
                  className="form-input"
                  value={accForm.color}
                  onChange={(e) => setAccForm({ ...accForm, color: e.target.value })}
                  style={{ height: 44, padding: 4 }}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ width: '100%' }}>
                {saving ? 'Menyimpan...' : 'Simpan rekening'}
              </button>
              {accounts.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '100%', marginTop: 8 }}
                  onClick={() => setShowAccountForm(false)}
                >
                  Batal
                </button>
              )}
            </form>
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%', marginBottom: 12 }}
              onClick={() => setShowAccountForm(true)}
            >
              <Plus size={16} /> Tambah rekening lagi
            </button>
          )}

          <div className="setup-wizard-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setWizardStep('intro')}>
              Kembali
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={accounts.length < 1}
              onClick={() => setWizardStep('pockets')}
            >
              Lanjut ke kantong <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {wizardStep === 'pockets' && (
        <div className="glass-card setup-wizard-card">
          <h2>2. Kantong</h2>
          <p className="setup-wizard-tip">
            Kantong membagi saldo rekening untuk tujuan tertentu. Setiap kantong wajib dikaitkan ke
            satu rekening.
          </p>

          {pockets.length > 0 && (
            <ul className="setup-created-list">
              {pockets.map((p) => (
                <li key={p.id}>
                  <span
                    className="setup-color-dot"
                    style={{ background: p.color || 'var(--text-muted)' }}
                  />
                  <div>
                    <strong>{p.name}</strong>
                    <small>{p.account?.name || 'Rekening'}</small>
                  </div>
                  <CheckCircle size={16} color="var(--emerald)" />
                </li>
              ))}
            </ul>
          )}

          {showPocketForm ? (
            <form onSubmit={handleCreatePocket}>
              <div className="form-group">
                <label className="form-label">Nama kantong</label>
                <input
                  className="form-input"
                  value={pocketForm.name}
                  onChange={(e) => setPocketForm({ ...pocketForm, name: e.target.value })}
                  placeholder="Mis. Operasional, Kebutuhan"
                  required
                  autoFocus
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
              </div>
              <div className="form-group">
                <label className="form-label">Warna</label>
                <input
                  type="color"
                  className="form-input"
                  value={pocketForm.color}
                  onChange={(e) => setPocketForm({ ...pocketForm, color: e.target.value })}
                  style={{ height: 44, padding: 4 }}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ width: '100%' }}>
                {saving ? 'Menyimpan...' : 'Simpan kantong'}
              </button>
              {pockets.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: '100%', marginTop: 8 }}
                  onClick={() => setShowPocketForm(false)}
                >
                  Batal
                </button>
              )}
            </form>
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%', marginBottom: 12 }}
              onClick={() => setShowPocketForm(true)}
            >
              <Plus size={16} /> Tambah kantong lagi
            </button>
          )}

          <div className="setup-wizard-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setWizardStep('accounts')}
            >
              Kembali
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving || pockets.length < 1}
              onClick={finishSetup}
            >
              {saving ? 'Menyiapkan...' : 'Selesai & lanjut tutorial'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
