'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Image as ImageIcon,
  LifeBuoy,
  LoaderCircle,
  Maximize2,
  MessageSquareReply,
  Minimize2,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useAdminAccess } from '@/components/AdminAccessProvider';
import { notifySupportUnreadChanged } from '@/components/SupportUnreadBadge';

type Option = { value: string; label: string };
type Agent = { id: string; name: string; email: string; adminRole: string };
type TicketListItem = {
  id: string;
  ticketNumber: string;
  subject: string;
  status: string;
  category: string;
  priority: string;
  lastMessageAt: string;
  waitingSince: string | null;
  unread: boolean;
  company: { id: string; name: string };
  createdBy: { id: string; name: string; email: string };
  assignedTo: { id: string; name: string; email: string } | null;
  _count: { messages: number };
};
type ListData = {
  items: TicketListItem[];
  agents: Agent[];
  categories: Option[];
  statuses: Option[];
  currentUserId: string;
  currentAdminRole: string;
  pagination: { page: number; total: number; totalPages: number };
};
type Attachment = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
};
type TicketDetail = TicketListItem & {
  createdAt: string;
  company: {
    id: string;
    name: string;
    subscription: { plan: string; status: string } | null;
  };
  createdBy: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
  };
  messages: Array<{
    id: string;
    authorRole: 'CUSTOMER' | 'SUPPORT';
    body: string;
    createdAt: string;
    author: { id: string; name: string; email: string };
    attachments: Attachment[];
  }>;
};

const REPLY_TEMPLATES = [
  {
    id: 'acknowledge',
    label: 'Konfirmasi tiket diterima',
    body: 'Halo {name},\n\nTerima kasih telah menghubungi Tim AturCuan. Tiket {ticket} sudah kami terima dan sedang kami periksa. Kami akan mengabari Anda kembali melalui tiket ini setelah proses pengecekan selesai.',
  },
  {
    id: 'need-details',
    label: 'Minta informasi tambahan',
    body: 'Halo {name},\n\nAgar kami dapat memeriksa kendala pada tiket {ticket}, mohon kirimkan informasi berikut:\n\n1. Waktu kendala terjadi\n2. Langkah yang dilakukan sebelum kendala muncul\n3. Pesan error yang terlihat\n4. Screenshot atau rekaman layar jika tersedia\n\nMohon hindari mengirimkan password, OTP, atau informasi kartu pembayaran.',
  },
  {
    id: 'account-login',
    label: 'Panduan akun atau login',
    body: 'Halo {name},\n\nMohon pastikan alamat email yang digunakan sudah benar, lalu coba fitur Lupa Password pada halaman masuk. Jika kendala masih terjadi, kirimkan waktu percobaan terakhir dan pesan error yang tampil. Jangan mengirimkan password atau kode OTP kepada siapa pun, termasuk Tim AturCuan.',
  },
  {
    id: 'billing',
    label: 'Pengecekan pembayaran atau plan',
    body: 'Halo {name},\n\nKami akan membantu memeriksa pembayaran pada tiket {ticket}. Mohon kirimkan tanggal dan waktu pembayaran, metode pembayaran, nominal, serta bukti pembayaran. Pastikan nomor kartu, OTP, atau data sensitif lainnya disamarkan.',
  },
  {
    id: 'integration',
    label: 'Pengecekan marketplace atau integrasi',
    body: 'Halo {name},\n\nUntuk pengecekan integrasi, mohon informasikan platform yang digunakan, nama toko atau akun terkait, waktu kendala terjadi, langkah terakhir sebelum error, dan screenshot pesan error. Jangan mengirimkan password, access token, atau kode OTP.',
  },
  {
    id: 'feature',
    label: 'Tanggapan saran fitur',
    body: 'Halo {name},\n\nTerima kasih atas saran yang Anda berikan melalui tiket {ticket}. Masukan tersebut sudah kami catat sebagai bahan evaluasi pengembangan AturCuan. Kami belum dapat menjanjikan waktu rilis, tetapi detail kebutuhan Anda akan diteruskan kepada tim terkait.',
  },
  {
    id: 'resolved',
    label: 'Konfirmasi masalah selesai',
    body: 'Halo {name},\n\nKendala pada tiket {ticket} sudah kami tangani. Silakan coba kembali dan beri tahu kami apabila masalah masih terjadi. Jika semuanya sudah berjalan normal, tiket ini akan kami tandai sebagai selesai.\n\nTerima kasih telah menggunakan AturCuan.',
  },
] as const;

function formatDate(value: string | null) {
  if (!value) return '—';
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

function label(options: Option[], value: string) {
  return options.find((option) => option.value === value)?.label || value;
}

export default function AdminSupportPage() {
  const { role, hasPermission } = useAdminAccess();
  const canManage = hasPermission('support_tickets.manage');
  const [list, setList] = useState<ListData | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [priority, setPriority] = useState('');
  const [assignedToId, setAssignedToId] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [replyMessage, setReplyMessage] = useState('');
  const [replyComposerOpen, setReplyComposerOpen] = useState(false);
  const [isDetailFullscreen, setIsDetailFullscreen] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '25',
        ...(search ? { search } : {}),
        ...(status ? { status } : {}),
        ...(category ? { category } : {}),
        ...(priority ? { priority } : {}),
        ...(assignedToId ? { assignedToId } : {}),
      });
      const response = await fetch(`/api/admin/support/tickets?${params}`, { cache: 'no-store' });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Gagal memuat antrean');
      setList(json);
      setError('');
      setSelectedId((current) => {
        if (current) return current;
        const requested =
          typeof window !== 'undefined'
            ? new URLSearchParams(window.location.search).get('ticket')
            : null;
        return requested || json.items[0]?.id || '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat antrean');
    } finally {
      setLoading(false);
    }
  }, [assignedToId, category, page, priority, search, status]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    try {
      const response = await fetch(`/api/admin/support/tickets/${encodeURIComponent(id)}`, {
        cache: 'no-store',
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Gagal memuat tiket');
      setDetail(json);
      setError('');
      await fetch(`/api/admin/support/tickets/${encodeURIComponent(id)}/read`, { method: 'POST' });
      notifySupportUnreadChanged();
      setList((current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                item.id === id ? { ...item, unread: false } : item
              ),
            }
          : current
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat tiket');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadList(), 250);
    return () => window.clearTimeout(timer);
  }, [loadList]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadDetail(selectedId), 0);
    return () => window.clearTimeout(timer);
  }, [loadDetail, selectedId]);

  useEffect(() => {
    if (!isDetailFullscreen) return;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsDetailFullscreen(false);
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [isDetailFullscreen]);

  const patchTicket = async (body: Record<string, unknown>, successMessage: string) => {
    if (!selectedId) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/support/tickets/${encodeURIComponent(selectedId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Gagal memperbarui tiket');
      setFeedback(successMessage);
      await Promise.all([loadList(), loadDetail(selectedId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui tiket');
    } finally {
      setSaving(false);
    }
  };

  const sendReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedId) return;
    const formElement = event.currentTarget;
    setReplying(true);
    setError('');
    const form = new FormData(formElement);
    form.delete('attachments');
    files.forEach((file) => form.append('attachments', file));
    try {
      const response = await fetch(
        `/api/admin/support/tickets/${encodeURIComponent(selectedId)}/messages`,
        { method: 'POST', body: form }
      );
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Gagal mengirim balasan');
      formElement.reset();
      setFiles([]);
      setReplyMessage('');
      setReplyComposerOpen(false);
      setFeedback('Balasan Tim AturCuan berhasil dikirim.');
      await Promise.all([loadList(), loadDetail(selectedId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim balasan');
    } finally {
      setReplying(false);
    }
  };

  const assignedToAnotherSupport =
    role === 'SUPPORT' &&
    detail?.assignedTo &&
    detail.assignedTo.id !== list?.currentUserId;

  const activeCount = useMemo(
    () => list?.items.filter((item) => item.status !== 'RESOLVED').length || 0,
    [list]
  );

  const applyReplyTemplate = (templateId: string) => {
    const template = REPLY_TEMPLATES.find((item) => item.id === templateId);
    if (!template || !detail) return;
    setReplyMessage(
      template.body
        .replaceAll('{name}', detail.createdBy.name)
        .replaceAll('{ticket}', detail.ticketNumber)
    );
    setReplyComposerOpen(true);
  };

  return (
    <div className="admin-page admin-support-page">
      <div className="page-header admin-page-header">
        <div>
          <div className="admin-title-row"><LifeBuoy size={22} /><h1 className="page-title">Tiket Support</h1></div>
          <p>Kelola laporan pelanggan, assignment petugas, dan antrean prioritas Business.</p>
        </div>
      </div>
      {error ? <div className="alert alert-danger">{error}</div> : null}
      {feedback ? <div className="alert alert-success">{feedback}</div> : null}

      <div className="glass-card-static admin-filter-bar support-admin-filters">
        <label className="support-admin-filter support-admin-filter-search">
          <span>Cari tiket</span>
          <span className="admin-search-field"><Search size={17} /><input className="form-input" placeholder="Nomor, judul, pengguna, workspace…" value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} /></span>
        </label>
        <label className="support-admin-filter">
          <span>Status</span>
          <select className="form-input" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
            <option value="">Semua status</option>
            {list?.statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="support-admin-filter">
          <span>Kategori</span>
          <select className="form-input" value={category} onChange={(event) => { setPage(1); setCategory(event.target.value); }}>
            <option value="">Semua kategori</option>
            {list?.categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="support-admin-filter">
          <span>Prioritas</span>
          <select className="form-input" value={priority} onChange={(event) => { setPage(1); setPriority(event.target.value); }}>
            <option value="">Semua prioritas</option><option value="BUSINESS">Business</option><option value="NORMAL">Normal</option>
          </select>
        </label>
        <label className="support-admin-filter">
          <span>Petugas</span>
          <select className="form-input" value={assignedToId} onChange={(event) => { setPage(1); setAssignedToId(event.target.value); }}>
            <option value="">Semua petugas</option><option value="unassigned">Belum ditugaskan</option>
            {list?.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
          </select>
        </label>
      </div>

      <div className="support-admin-summary">
        <span>{list?.pagination.total || 0} tiket ditemukan</span>
        <div className="support-admin-summary-actions">
          <span>{activeCount} tiket aktif pada halaman ini</span>
          <button className="btn btn-secondary btn-sm" onClick={() => void loadList()} disabled={loading}>
            <RefreshCw className={loading ? 'spin' : undefined} size={15} />Segarkan
          </button>
        </div>
      </div>

      <div className="support-admin-layout">
        <section className="glass-card-static support-admin-queue">
          <header className="support-admin-queue-head">
            <div>
              <h2>Antrean tiket</h2>
              <p>Prioritas Business ditampilkan lebih dahulu.</p>
            </div>
            <strong>{list?.pagination.total || 0}</strong>
          </header>
          {loading && !list ? (
            <div className="support-empty"><LoaderCircle className="spin" size={22} />Memuat antrean…</div>
          ) : !list?.items.length ? (
            <div className="support-empty"><LifeBuoy size={28} /><h3>Antrean kosong</h3><p>Tidak ada tiket yang sesuai filter.</p></div>
          ) : list.items.map((ticket) => (
            <button
              type="button"
              className={`support-admin-ticket${selectedId === ticket.id ? ' is-active' : ''}${ticket.unread ? ' is-unread' : ''}`}
              key={ticket.id}
              onClick={() => {
                if (ticket.id !== selectedId) {
                  setReplyMessage('');
                  setFiles([]);
                  setReplyComposerOpen(false);
                }
                setSelectedId(ticket.id);
              }}
            >
              <div><span>{ticket.ticketNumber}</span>{ticket.priority === 'BUSINESS' ? <strong>BUSINESS</strong> : null}{ticket.unread ? <i /> : null}</div>
              <h3>{ticket.subject}</h3>
              <p>{ticket.createdBy.name} · {ticket.company.name}</p>
              <footer>
                <span className={`support-status is-${ticket.status.toLowerCase()}`}>{label(list.statuses, ticket.status)}</span>
                <span className="support-admin-ticket-message-count">{ticket._count.messages} pesan</span>
                <time>{formatDate(ticket.lastMessageAt)}</time>
              </footer>
            </button>
          ))}
          {list ? (
            <div className="support-admin-pagination">
              <button className="btn btn-secondary btn-sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={15} /></button>
              <span>{list.pagination.page} / {list.pagination.totalPages}</span>
              <button className="btn btn-secondary btn-sm" disabled={page >= list.pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)}><ChevronRight size={15} /></button>
            </div>
          ) : null}
        </section>

        <section
          className={`glass-card-static support-admin-detail${isDetailFullscreen ? ' is-fullscreen' : ''}`}
        >
          {detailLoading ? (
            <div className="support-empty"><LoaderCircle className="spin" size={22} />Memuat tiket…</div>
          ) : !detail ? (
            <div className="support-empty"><LifeBuoy size={30} /><h3>Pilih tiket</h3><p>Detail percakapan akan muncul di sini.</p></div>
          ) : (
            <>
              <div className="support-admin-detail-scroll">
                <div className={`support-admin-ticket-toolbar${canManage ? ' has-controls' : ''}`}>
                <header className="support-admin-detail-head">
                  <div title={`${detail.ticketNumber} · ${label(list?.categories || [], detail.category)} · ${detail.subject}`}>
                    <div className="support-ticket-meta">
                      <span>{detail.ticketNumber}</span>
                      {detail.priority === 'BUSINESS' ? <strong>Prioritas Business</strong> : null}
                    </div>
                    <h2>{detail.subject}</h2>
                    <div className="support-admin-ticket-customer" title={`${detail.createdBy.name} · ${detail.createdBy.email}`}>
                      <Building2 size={14} />
                      <strong>{detail.createdBy.name}</strong>
                      <span>{detail.createdBy.email}</span>
                    </div>
                  </div>
                  <div className="support-admin-detail-head-actions">
                    {!canManage ? <span className={`support-status is-${detail.status.toLowerCase()}`}>{label(list?.statuses || [], detail.status)}</span> : null}
                    <button
                      type="button"
                      className="btn btn-sm support-admin-fullscreen-btn"
                      onClick={() => setIsDetailFullscreen((current) => !current)}
                      aria-label={isDetailFullscreen ? 'Keluar dari layar penuh' : 'Tampilkan tiket layar penuh'}
                      title={isDetailFullscreen ? 'Keluar dari layar penuh (Esc)' : 'Tampilkan layar penuh'}
                    >
                      {isDetailFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                    </button>
                  </div>
                </header>

                <div className={`support-admin-overview${canManage ? ' has-controls' : ''}`}>
                {canManage ? (
                  <div className="support-admin-controls">
                    <label><span>Status</span><select className="form-input" value={detail.status} disabled={saving} onChange={(event) => void patchTicket({ status: event.target.value }, 'Status tiket diperbarui.')} >
                      {list?.statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select></label>
                    {role === 'OWNER' || role === 'OPERATIONS' ? (
                      <label><span>Penanggung jawab</span><select className="form-input" value={detail.assignedTo?.id || ''} disabled={saving} onChange={(event) => void patchTicket({ assignedToId: event.target.value || null }, 'Penanggung jawab diperbarui.')} >
                        <option value="">Belum ditugaskan</option>
                        {list?.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                      </select></label>
                    ) : (
                      <div className="support-claim-control">
                        <span>Penanggung jawab</span>
                        <button className="btn btn-secondary btn-sm" disabled={saving || Boolean(assignedToAnotherSupport)} onClick={() => void patchTicket({ assignedToId: detail.assignedTo?.id === list?.currentUserId ? null : list?.currentUserId }, detail.assignedTo?.id === list?.currentUserId ? 'Tiket dilepas.' : 'Tiket diambil.')} >
                          <UserCheck size={15} />{detail.assignedTo?.id === list?.currentUserId ? 'Lepas tiket' : detail.assignedTo ? `Ditangani ${detail.assignedTo.name}` : 'Ambil tiket'}
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}
                </div>
                </div>

                <div className="support-conversation support-admin-conversation">
                  {detail.messages.map((message) => (
                    <article className={`support-message is-${message.authorRole.toLowerCase()}`} key={message.id}>
                      <div className="support-message-head">
                        <strong>{message.authorRole === 'SUPPORT' ? <><ShieldCheck size={15} />Tim AturCuan <small>({message.author.name})</small></> : message.author.name}</strong>
                        <time>{formatDate(message.createdAt)}</time>
                      </div>
                      <p>{message.body}</p>
                      {message.attachments.length ? <div className="support-attachments">{message.attachments.map((attachment) => (
                        <a href={`/api/support/attachments/${attachment.id}`} target="_blank" rel="noreferrer" key={attachment.id}>
                          {attachment.mimeType === 'application/pdf' ? <FileText size={16} /> : <ImageIcon size={16} />}
                          <span><strong>{attachment.originalName}</strong><small>{formatSize(attachment.sizeBytes)}</small></span><Download size={15} />
                        </a>
                      ))}</div> : null}
                    </article>
                  ))}
                </div>
              </div>

              {canManage && !replyComposerOpen ? (
                <div className="support-admin-reply-collapsed">
                  <div>
                    <ShieldCheck size={17} />
                    <span><strong>Balas sebagai Tim AturCuan</strong><small>Editor tetap tersedia di bawah.</small></span>
                  </div>
                  <select
                    className="form-input"
                    value=""
                    disabled={Boolean(assignedToAnotherSupport)}
                    onChange={(event) => applyReplyTemplate(event.target.value)}
                    aria-label="Pilih template balasan cepat"
                  >
                    <option value="">Gunakan template cepat…</option>
                    {REPLY_TEMPLATES.map((template) => (
                      <option key={template.id} value={template.id}>{template.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={Boolean(assignedToAnotherSupport)}
                    onClick={() => setReplyComposerOpen(true)}
                  >
                    <MessageSquareReply size={16} />Tulis balasan
                  </button>
                </div>
              ) : canManage ? (
                <form className="support-admin-reply" onSubmit={sendReply}>
                  {assignedToAnotherSupport ? <div className="alert alert-warning">Tiket sedang ditangani {detail.assignedTo?.name}. Owner atau Operations tetap dapat mengambil alih.</div> : null}
                  <div className="support-admin-reply-head">
                    <div><ShieldCheck size={17} /><span><strong>Balas sebagai Tim AturCuan</strong><small>Identitas petugas hanya disimpan untuk audit internal.</small></span></div>
                    <div className="support-admin-reply-head-actions">
                      <small>Pesan dikirim sebagai teks biasa.</small>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        aria-label="Tutup editor balasan"
                        onClick={() => setReplyComposerOpen(false)}
                      >
                        <ChevronDown size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="support-admin-template-bar">
                    <label>
                      <span><Sparkles size={15} />Template balasan</span>
                      <select
                        className="form-input"
                        data-testid="support-reply-template"
                        value=""
                        disabled={Boolean(assignedToAnotherSupport)}
                        onChange={(event) => applyReplyTemplate(event.target.value)}
                      >
                        <option value="">Pilih template…</option>
                        {REPLY_TEMPLATES.map((template) => (
                          <option key={template.id} value={template.id}>{template.label}</option>
                        ))}
                      </select>
                    </label>
                    <small>Template mengisi draft dan tetap dapat diedit sebelum dikirim.</small>
                  </div>
                  <textarea
                    className="form-input support-textarea"
                    data-testid="support-reply-message"
                    name="message"
                    minLength={10}
                    maxLength={5000}
                    required
                    disabled={Boolean(assignedToAnotherSupport)}
                    placeholder="Balasan akan tampil sebagai Tim AturCuan."
                    value={replyMessage}
                    onChange={(event) => setReplyMessage(event.target.value)}
                  />
                  <div className="support-reply-actions">
                    <label className="support-file-picker"><Paperclip size={16} /><span>{files.length ? `${files.length} file dipilih` : 'Tambah lampiran'}</span><input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" disabled={Boolean(assignedToAnotherSupport)} onChange={(event) => {
                      const next = Array.from(event.target.files || []);
                      if (next.length > 3) { setError('Maksimal 3 lampiran per pesan.'); return; }
                      setFiles(next);
                    }} /></label>
                    <select className="form-input" name="status" defaultValue="WAITING_USER" disabled={Boolean(assignedToAnotherSupport)}>
                      <option value="WAITING_USER">Kirim & menunggu pengguna</option>
                      <option value="RESOLVED">Kirim & selesaikan</option>
                      <option value="IN_PROGRESS">Kirim & tetap diproses</option>
                    </select>
                    <button className="btn btn-primary" disabled={replying || Boolean(assignedToAnotherSupport)}>
                      {replying ? <LoaderCircle className="spin" size={16} /> : <Send size={16} />}{replying ? 'Mengirim…' : 'Kirim'}
                    </button>
                  </div>
                </form>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
