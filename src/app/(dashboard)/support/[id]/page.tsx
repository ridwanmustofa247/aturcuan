'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Download,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  MessageSquareText,
  Paperclip,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { notifySupportUnreadChanged } from '@/components/SupportUnreadBadge';

type Attachment = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
};
type Message = {
  id: string;
  authorRole: 'CUSTOMER' | 'SUPPORT';
  body: string;
  createdAt: string;
  author: { id: string | null; name: string };
  attachments: Attachment[];
};
type TicketDetail = {
  id: string;
  ticketNumber: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  createdAt: string;
  company: { id: string; name: string };
  createdBy: { id: string; name: string };
  assignedTo: { id: string; name: string } | null;
  messages: Message[];
  categories: Array<{ value: string; label: string }>;
  statuses: Array<{ value: string; label: string }>;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}

export default function SupportTicketDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [files, setFiles] = useState<File[]>([]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/support/tickets/${encodeURIComponent(id)}`, { cache: 'no-store' });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Gagal memuat tiket');
      setTicket(json);
      setError('');
      await fetch(`/api/support/tickets/${encodeURIComponent(id)}/read`, { method: 'POST' });
      notifySupportUnreadChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat tiket');
    } finally {
      setLoading(false);
    }
  }, [id]);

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
      const response = await fetch(`/api/support/tickets/${encodeURIComponent(id)}/messages`, {
        method: 'POST',
        body: form,
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Gagal mengirim balasan');
      formElement.reset();
      setFiles([]);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim balasan');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="glass-card-static support-empty"><LoaderCircle className="spin" size={24} />Memuat tiket…</div>;
  }

  if (!ticket) {
    return (
      <div className="support-page">
        {error ? <div className="alert alert-danger">{error}</div> : null}
        <Link className="btn btn-secondary" href="/support"><ArrowLeft size={16} />Kembali ke Pusat Bantuan</Link>
      </div>
    );
  }

  const statusLabel = ticket.statuses.find((item) => item.value === ticket.status)?.label || ticket.status;
  const categoryLabel = ticket.categories.find((item) => item.value === ticket.category)?.label || ticket.category;

  return (
    <div className="support-page support-detail-page">
      <Link className="support-back-link" href="/support"><ArrowLeft size={16} />Pusat Bantuan</Link>
      <div className="page-header support-detail-header">
        <div>
          <div className="support-ticket-meta">
            <span>{ticket.ticketNumber}</span><span>{categoryLabel}</span>
            {ticket.priority === 'BUSINESS' ? <strong>Prioritas Business</strong> : null}
          </div>
          <h1 className="page-title">{ticket.subject}</h1>
          <p className="page-subtitle">{ticket.company.name} · Dibuat {formatDate(ticket.createdAt)}</p>
        </div>
        <span className={`support-status is-${ticket.status.toLowerCase()}`}>{statusLabel}</span>
      </div>
      {error ? <div className="alert alert-danger">{error}</div> : null}

      <section className="glass-card-static support-customer-thread">
        <header className="support-thread-heading">
          <div><MessageSquareText size={17} /><h2>Percakapan</h2></div>
          <span>{ticket.messages.length} pesan</span>
        </header>

        <div className="support-conversation">
          {ticket.messages.map((message) => (
            <article className={`support-message is-${message.authorRole.toLowerCase()}`} key={message.id}>
              <div className="support-message-head">
                <strong>{message.authorRole === 'SUPPORT' ? <><ShieldCheck size={15} />Tim AturCuan</> : message.author.name}</strong>
                <time>{formatDate(message.createdAt)}</time>
              </div>
              <p>{message.body}</p>
              {message.attachments.length ? (
                <div className="support-attachments">
                  {message.attachments.map((attachment) => (
                    <a href={`/api/support/attachments/${attachment.id}`} target="_blank" rel="noreferrer" key={attachment.id}>
                      {attachment.mimeType === 'application/pdf' ? <FileText size={16} /> : <ImageIcon size={16} />}
                      <span><strong>{attachment.originalName}</strong><small>{formatSize(attachment.sizeBytes)}</small></span>
                      <Download size={15} />
                    </a>
                  ))}
                </div>
              ) : null}
            </article>
          ))}
        </div>

        <form className="support-reply-form" onSubmit={submit}>
          <label className="form-group">
            <span>Balas tiket</span>
            <textarea className="form-input support-textarea" name="message" minLength={10} maxLength={5000} required placeholder={ticket.status === 'RESOLVED' ? 'Balasan akan membuka kembali tiket ini.' : 'Tulis informasi tambahan atau jawaban Anda.'} />
          </label>
          <div className="support-reply-actions">
            <label className="support-file-picker">
              <Paperclip size={16} />
              <span>{files.length ? `${files.length} file dipilih` : 'Tambah lampiran'}</span>
              <input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => {
                const next = Array.from(event.target.files || []);
                if (next.length > 3) {
                  setError('Maksimal 3 lampiran per pesan.');
                  return;
                }
                setFiles(next);
              }} />
            </label>
            <button className="btn btn-primary" disabled={submitting}>
              {submitting ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />}
              {submitting ? 'Mengirim…' : 'Kirim balasan'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
