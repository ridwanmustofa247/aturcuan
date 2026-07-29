'use client';

import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CreditCard, History, Plus, Store, X } from 'lucide-react';
import { formatDate } from '@/lib/utils';

type PriceVersion = {
  id: string;
  plan: string;
  monthlyAmount: number;
  yearlyAmount: number;
  effectiveFrom: string;
  createdAt: string;
  canceledAt: string | null;
  createdBy: { name: string; email: string } | null;
};
type PlanPrice = {
  plan: 'BASIC' | 'PRO' | 'BUSINESS';
  label: string;
  active: PriceVersion | null;
  scheduled: PriceVersion[];
  history: PriceVersion[];
};
type PlanResponse = { currency: string; plans: PlanPrice[]; storeNotice: string };

function formatRupiah(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

export default function AdminPlansPage() {
  const [data, setData] = useState<PlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [editing, setEditing] = useState<PlanPrice | null>(null);
  const [monthly, setMonthly] = useState('');
  const [yearly, setYearly] = useState('');
  const [mode, setMode] = useState<'now' | 'scheduled'>('now');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/plans');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal memuat harga plan');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat harga plan');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const openForm = (plan: PlanPrice) => {
    setEditing(plan);
    setMonthly(String(plan.active?.monthlyAmount || ''));
    setYearly(String(plan.active?.yearlyAmount || ''));
    setMode('now');
    setEffectiveFrom('');
    setError('');
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/plans/${editing.plan}/prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          monthlyAmount: Number(monthly),
          yearlyAmount: Number(yearly),
          ...(mode === 'scheduled' ? { effectiveFrom: new Date(effectiveFrom).toISOString() } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan harga');
      setEditing(null);
      setFeedback(mode === 'scheduled' ? 'Harga baru berhasil dijadwalkan.' : 'Harga baru langsung aktif.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan harga');
    } finally {
      setSaving(false);
    }
  };

  const cancelScheduled = async (plan: PlanPrice, version: PriceVersion) => {
    if (!window.confirm(`Batalkan harga ${plan.label} yang berlaku ${formatDate(version.effectiveFrom)}?`)) return;
    const res = await fetch(`/api/admin/plans/${plan.plan}/prices/${version.id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Gagal membatalkan harga');
      return;
    }
    setFeedback('Harga terjadwal berhasil dibatalkan.');
    await load();
  };

  return (
    <div className="admin-page">
      <div className="page-header admin-page-header">
        <div>
          <div className="admin-title-row"><CreditCard size={22} /><h1 className="page-title">Plan & Harga</h1></div>
          <p>Kelola harga web bulanan dan tahunan melalui versi harga yang tidak dapat ditimpa.</p>
        </div>
      </div>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      {feedback ? <div className="alert alert-success">{feedback}</div> : null}
      <div className="glass-card-static admin-store-notice"><Store size={18} /><span>{data?.storeNotice || 'Harga App Store dan Google Play dikelola di store masing-masing.'}</span></div>

      {loading && !data ? <div className="glass-card-static admin-empty">Memuat harga plan...</div> : (
        <section className="admin-price-grid">
          {data?.plans.map((plan) => (
            <article className="glass-card-static admin-price-card" key={plan.plan}>
              <div className="admin-section-heading">
                <div><CreditCard size={18} /><h2>{plan.label}</h2></div>
                <span className="badge badge-emerald">Aktif</span>
              </div>
              {plan.active ? (
                <div className="admin-price-current">
                  <strong>{formatRupiah(plan.active.monthlyAmount)}<small>/bulan</small></strong>
                  <span>{formatRupiah(plan.active.yearlyAmount)} /tahun</span>
                  <small>Berlaku sejak {formatDate(plan.active.effectiveFrom)}</small>
                </div>
              ) : <p>Belum ada harga aktif.</p>}
              <button type="button" className="btn btn-primary" onClick={() => openForm(plan)}><Plus size={16} /> Buat versi harga</button>

              <div className="admin-price-subsection">
                <h3><CalendarClock size={16} /> Terjadwal</h3>
                {plan.scheduled.length ? plan.scheduled.map((version) => (
                  <div className="admin-price-version" key={version.id}>
                    <span><strong>{formatRupiah(version.monthlyAmount)} / {formatRupiah(version.yearlyAmount)}</strong><small>Aktif {formatDate(version.effectiveFrom)}</small></span>
                    <button className="btn btn-ghost btn-sm" onClick={() => cancelScheduled(plan, version)} title="Batalkan"><X size={16} /></button>
                  </div>
                )) : <p className="admin-note">Tidak ada harga terjadwal.</p>}
              </div>

              <details className="admin-history">
                <summary><History size={16} /> Riwayat ({plan.history.length})</summary>
                {plan.history.map((version) => (
                  <div className="admin-price-version" key={version.id}>
                    <span><strong>{formatRupiah(version.monthlyAmount)} /bulan</strong><small>{formatDate(version.effectiveFrom)} · {version.canceledAt ? 'Dibatalkan' : 'Permanen'}</small></span>
                  </div>
                ))}
              </details>
            </article>
          ))}
        </section>
      )}

      {editing ? (
        <div className="modal-overlay" onClick={() => setEditing(null)}>
          <form className="modal-content admin-price-modal" onSubmit={save} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><div><h2>Harga baru {editing.label}</h2><p>Versi aktif lama tetap tersimpan dalam histori.</p></div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}><X size={18} /></button></div>
            <label className="form-group"><span>Harga bulanan (IDR)</span><input className="form-input" type="number" min="1" step="1" value={monthly} onChange={(e) => setMonthly(e.target.value)} required /></label>
            <label className="form-group"><span>Harga tahunan (IDR)</span><input className="form-input" type="number" min="1" step="1" value={yearly} onChange={(e) => setYearly(e.target.value)} required /></label>
            <label className="form-group"><span>Waktu berlaku</span><select className="form-input" value={mode} onChange={(e) => setMode(e.target.value as 'now' | 'scheduled')}><option value="now">Berlaku langsung</option><option value="scheduled">Jadwalkan</option></select></label>
            {mode === 'scheduled' ? <label className="form-group"><span>Tanggal dan jam aktif</span><input className="form-input" type="datetime-local" value={effectiveFrom} min={new Date().toISOString().slice(0, 16)} onChange={(e) => setEffectiveFrom(e.target.value)} required /></label> : null}
            <div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Batal</button><button className="btn btn-primary" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan versi harga'}</button></div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
