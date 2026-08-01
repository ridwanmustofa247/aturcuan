'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ChevronRight,
  CircleHelp,
  FileText,
  LifeBuoy,
  LoaderCircle,
  MessageSquareText,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import DashboardHeaderActions from '@/components/DashboardHeaderActions';

type Ticket = {
  id: string;
  ticketNumber: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  lastMessageAt: string;
  unread: boolean;
  createdBy: { id: string; name: string };
  assignedTo: { id: string; name: string } | null;
  _count: { messages: number };
};

type Option = { value: string; label: string };
type TicketListResponse = {
  items: Ticket[];
  categories: Option[];
  statuses: Option[];
};

const FAQS = [
  ['Saya tidak bisa masuk ke akun. Apa yang harus dilakukan?', 'Gunakan menu Lupa Password pada halaman masuk. Jika tetap tidak bisa masuk, hubungi email atau WhatsApp pada halaman Kontak.'],
  ['Pembayaran berhasil tetapi plan belum aktif.', 'Tunggu beberapa menit lalu muat ulang halaman Langganan. Jika belum aktif, buat tiket kategori Langganan & pembayaran dan lampirkan bukti pembayaran.'],
  ['Mengapa saya tidak bisa menambah data atau membuka fitur?', 'Setiap plan memiliki batas transaksi, rekening, anggota, dan akses fitur berbeda. Lihat rincian plan aktif pada halaman Langganan.'],
  ['Marketplace atau WhatsApp gagal tersambung.', 'Pastikan akun dan izin integrasi masih aktif. Sertakan platform, waktu kejadian, pesan error, serta screenshot di dalam tiket.'],
  ['Data laporan berbeda dari transaksi.', 'Periksa periode, rekening, kategori, serta tanggal transaksi. Jika tetap berbeda, kirim tiket dengan periode dan contoh transaksi terkait.'],
] as const;

function formatDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function optionLabel(options: Option[], value: string) {
  return options.find((option) => option.value === value)?.label || value;
}

export default function SupportPage() {
  const [data, setData] = useState<TicketListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [files, setFiles] = useState<File[]>([]);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/support/tickets', { cache: 'no-store' });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Gagal memuat tiket');
      setData(json);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat tiket');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    setSubmitting(true);
    setError('');
    const form = new FormData(formElement);
    form.delete('attachments');
    files.forEach((file) => form.append('attachments', file));
    try {
      const response = await fetch('/api/support/tickets', { method: 'POST', body: form });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Gagal membuat tiket');
      formElement.reset();
      setFiles([]);
      setShowForm(false);
      setFeedback(`Tiket ${json.ticketNumber} berhasil dibuat.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat tiket');
    } finally {
      setSubmitting(false);
    }
  };

  const selectFiles = (selected: FileList | null) => {
    const next = Array.from(selected || []);
    if (next.length > 3) {
      setError('Maksimal 3 lampiran per pesan.');
      return;
    }
    setFiles(next);
    setError('');
  };

  return (
    <div className="support-page">
      <div className="page-header support-page-header">
        <div>
          <div className="support-title-row"><LifeBuoy size={24} /><h1 className="page-title">Pusat Bantuan</h1></div>
          <p className="page-subtitle">Temukan jawaban cepat atau laporkan masalah kepada Tim AturCuan.</p>
        </div>
        <DashboardHeaderActions>
          <button className="btn btn-primary" onClick={() => setShowForm((value) => !value)}>
            {showForm ? <X size={17} /> : <Plus size={17} />}
            <span
              className="dashboard-header-action-label"
              data-mobile-label={showForm ? 'Tutup' : 'Buat Tiket'}
            >
              {showForm ? 'Tutup formulir' : 'Buat tiket'}
            </span>
          </button>
        </DashboardHeaderActions>
      </div>

      {error ? <div className="alert alert-danger">{error}</div> : null}
      {feedback ? <div className="alert alert-success">{feedback}</div> : null}

      {showForm ? (
        <form className="glass-card-static support-create-card" onSubmit={submit}>
          <div className="support-section-heading">
            <div><Send size={19} /><h2>Ceritakan masalah Anda</h2></div>
            <span>Tim kami akan membalas melalui tiket dan email.</span>
          </div>
          <div className="support-form-grid">
            <label className="form-group">
              <span>Kategori</span>
              <select className="form-input" name="category" required defaultValue="">
                <option value="" disabled>Pilih kategori</option>
                {data?.categories.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="form-group">
              <span>Judul masalah</span>
              <input className="form-input" name="subject" minLength={5} maxLength={120} required placeholder="Contoh: Pembayaran berhasil, plan belum aktif" />
            </label>
          </div>
          <label className="form-group">
            <span>Detail masalah</span>
            <textarea className="form-input support-textarea" name="message" minLength={10} maxLength={5000} required placeholder="Jelaskan apa yang terjadi, kapan terjadi, dan langkah yang sudah dicoba." />
          </label>
          <label className="support-file-picker">
            <Paperclip size={17} />
            <span>{files.length ? `${files.length} lampiran dipilih` : 'Lampirkan screenshot atau PDF'}</span>
            <input type="file" name="attachments" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => selectFiles(event.target.files)} />
          </label>
          {files.length ? (
            <div className="support-selected-files">
              {files.map((file) => <span key={`${file.name}-${file.size}`}><FileText size={14} />{file.name}</span>)}
            </div>
          ) : null}
          <div className="support-form-footer">
            <small>Maksimal 3 file. Gambar maksimal 2 MB, PDF maksimal 5 MB, total 10 MB.</small>
            <button className="btn btn-primary" disabled={submitting}>
              {submitting ? <LoaderCircle className="spin" size={17} /> : <Send size={17} />}
              {submitting ? 'Mengirim…' : 'Kirim tiket'}
            </button>
          </div>
        </form>
      ) : null}

      <section className="support-faq-section">
        <div className="support-section-heading">
          <div><Sparkles size={19} /><h2>Jawaban cepat</h2></div>
          <span>Coba langkah ini sebelum membuat tiket.</span>
        </div>
        <div className="support-faq-grid">
          {FAQS.map(([question, answer]) => (
            <details className="glass-card-static support-faq-card" key={question}>
              <summary><CircleHelp size={17} /><span>{question}</span><ChevronRight size={17} /></summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section>
        <div className="support-section-heading">
          <div><MessageSquareText size={19} /><h2>Tiket Anda</h2></div>
          <span>{data?.items.length || 0} tiket</span>
        </div>
        {loading ? (
          <div className="glass-card-static support-empty"><LoaderCircle className="spin" size={24} />Memuat tiket…</div>
        ) : !data?.items.length ? (
          <div className="glass-card-static support-empty">
            <LifeBuoy size={32} />
            <h3>Belum ada tiket</h3>
            <p>Buat tiket ketika Anda membutuhkan bantuan dari Tim AturCuan.</p>
          </div>
        ) : (
          <div className="support-ticket-list">
            {data.items.map((ticket) => (
              <Link href={`/support/${ticket.id}`} className={`glass-card-static support-ticket-card${ticket.unread ? ' is-unread' : ''}`} key={ticket.id}>
                <div className="support-ticket-card-main">
                  <div className="support-ticket-meta">
                    <span>{ticket.ticketNumber}</span>
                    <span>{optionLabel(data.categories, ticket.category)}</span>
                    {ticket.priority === 'BUSINESS' ? <strong>Prioritas Business</strong> : null}
                  </div>
                  <h3>{ticket.subject}</h3>
                  <p>Dibuat oleh {ticket.createdBy.name} · {ticket._count.messages} pesan · diperbarui {formatDate(ticket.lastMessageAt)}</p>
                </div>
                <div className="support-ticket-card-side">
                  {ticket.unread ? <span className="support-unread-dot">Baru</span> : null}
                  <span className={`support-status is-${ticket.status.toLowerCase()}`}>{optionLabel(data.statuses, ticket.status)}</span>
                  <ChevronRight size={18} />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="support-contact-note">
        Tidak dapat masuk ke akun? Gunakan <Link href="/contact">email atau WhatsApp pada halaman Kontak</Link>.
      </div>
    </div>
  );
}
