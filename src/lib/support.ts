import crypto from 'crypto';
import type {
  Prisma,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '@prisma/client';
import type { MemberRole } from '@/lib/api-auth';
import type { AdminRole } from '@/lib/admin-permissions';

export const SUPPORT_CATEGORIES: Array<{
  value: SupportTicketCategory;
  label: string;
}> = [
  { value: 'TECHNICAL', label: 'Masalah teknis' },
  { value: 'ACCOUNT_ACCESS', label: 'Akun & login' },
  { value: 'BILLING', label: 'Langganan & pembayaran' },
  { value: 'MARKETPLACE_INTEGRATION', label: 'Marketplace & integrasi' },
  { value: 'FEATURE_REQUEST', label: 'Saran fitur' },
  { value: 'OTHER', label: 'Lainnya' },
];

export const SUPPORT_STATUSES: Array<{
  value: SupportTicketStatus;
  label: string;
}> = [
  { value: 'OPEN', label: 'Baru' },
  { value: 'IN_PROGRESS', label: 'Diproses' },
  { value: 'WAITING_USER', label: 'Menunggu Anda' },
  { value: 'RESOLVED', label: 'Selesai' },
];

export const SUPPORT_FAQS = [
  {
    question: 'Saya tidak bisa masuk ke akun. Apa yang harus dilakukan?',
    answer:
      'Gunakan menu Lupa Password pada halaman masuk. Jika Anda tetap tidak bisa masuk, hubungi tim melalui email atau WhatsApp pada halaman Kontak.',
  },
  {
    question: 'Pembayaran berhasil tetapi plan belum aktif.',
    answer:
      'Tunggu beberapa menit lalu muat ulang halaman Langganan. Jika plan masih belum aktif, buat tiket kategori Langganan & pembayaran dan lampirkan bukti pembayaran.',
  },
  {
    question: 'Mengapa saya tidak bisa menambah data atau membuka fitur tertentu?',
    answer:
      'Setiap plan memiliki batas transaksi, rekening, anggota, dan akses fitur yang berbeda. Rincian batas aktif dapat dilihat pada halaman Langganan.',
  },
  {
    question: 'Marketplace atau WhatsApp gagal tersambung.',
    answer:
      'Pastikan akun dan izin integrasi masih aktif. Sertakan nama platform, waktu kejadian, pesan error, dan screenshot saat membuat tiket.',
  },
  {
    question: 'Data laporan terlihat berbeda dari transaksi.',
    answer:
      'Periksa periode laporan, rekening, kategori, serta tanggal transaksi. Bila selisih tetap ada, kirim tiket beserta periode dan contoh transaksi terkait.',
  },
] as const;

const CATEGORY_SET = new Set(SUPPORT_CATEGORIES.map(({ value }) => value));
const STATUS_SET = new Set(SUPPORT_STATUSES.map(({ value }) => value));

export const SUPPORT_FORM_MAX_BYTES = 12 * 1024 * 1024;
export const SUPPORT_SUBJECT_MIN = 5;
export const SUPPORT_SUBJECT_MAX = 120;
export const SUPPORT_MESSAGE_MIN = 10;
export const SUPPORT_MESSAGE_MAX = 5_000;

export function isSupportCategory(value: unknown): value is SupportTicketCategory {
  return typeof value === 'string' && CATEGORY_SET.has(value as SupportTicketCategory);
}

export function isSupportStatus(value: unknown): value is SupportTicketStatus {
  return typeof value === 'string' && STATUS_SET.has(value as SupportTicketStatus);
}

export function supportCategoryLabel(category: SupportTicketCategory) {
  return SUPPORT_CATEGORIES.find(({ value }) => value === category)?.label || 'Lainnya';
}

export function supportStatusLabel(status: SupportTicketStatus) {
  return SUPPORT_STATUSES.find(({ value }) => value === status)?.label || status;
}

export function validateSupportSubject(value: unknown) {
  const subject = typeof value === 'string' ? value.trim() : '';
  if (subject.length < SUPPORT_SUBJECT_MIN || subject.length > SUPPORT_SUBJECT_MAX) {
    return {
      ok: false as const,
      error: `Judul harus ${SUPPORT_SUBJECT_MIN}–${SUPPORT_SUBJECT_MAX} karakter`,
    };
  }
  return { ok: true as const, value: subject };
}

export function validateSupportMessage(value: unknown) {
  const message = typeof value === 'string' ? value.trim() : '';
  if (message.length < SUPPORT_MESSAGE_MIN || message.length > SUPPORT_MESSAGE_MAX) {
    return {
      ok: false as const,
      error: `Pesan harus ${SUPPORT_MESSAGE_MIN}–${SUPPORT_MESSAGE_MAX.toLocaleString('id-ID')} karakter`,
    };
  }
  return { ok: true as const, value: message };
}

export function generateSupportTicketNumber(now = new Date()) {
  const date = [
    String(now.getUTCFullYear()).slice(-2),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0'),
  ].join('');
  return `AC-${date}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function priorityForPlan(plan: string): SupportTicketPriority {
  return plan === 'BUSINESS' ? 'BUSINESS' : 'NORMAL';
}

export function canWorkspaceRoleSeeTicket(
  role: MemberRole,
  userId: string,
  createdById: string
) {
  return role === 'OWNER' || role === 'ADMIN' || userId === createdById;
}

export function canAdminAssignSupportTicket(input: {
  role: AdminRole;
  actorUserId: string;
  currentAssignedToId: string | null;
  nextAssignedToId: string | null;
}) {
  if (input.role === 'OWNER' || input.role === 'OPERATIONS') return true;
  if (input.role !== 'SUPPORT') return false;
  return (
    input.nextAssignedToId === input.actorUserId ||
    (input.nextAssignedToId === null &&
      input.currentAssignedToId === input.actorUserId)
  );
}

export function canAdminReplyToSupportTicket(input: {
  role: AdminRole;
  actorUserId: string;
  assignedToId: string | null;
}) {
  if (input.role === 'OWNER' || input.role === 'OPERATIONS') return true;
  return (
    input.role === 'SUPPORT' &&
    (!input.assignedToId || input.assignedToId === input.actorUserId)
  );
}

export function workspaceTicketWhere(input: {
  companyId: string;
  userId: string;
  role: MemberRole;
}): Prisma.SupportTicketWhereInput {
  return {
    companyId: input.companyId,
    ...(input.role === 'OWNER' || input.role === 'ADMIN'
      ? {}
      : { createdById: input.userId }),
  };
}

export function nextTicketStateAfterCustomerReply() {
  const now = new Date();
  return {
    status: 'OPEN' as SupportTicketStatus,
    waitingSince: now,
    resolvedAt: null,
    lastMessageAt: now,
  };
}

export function ticketStateForAdminStatus(
  status: SupportTicketStatus,
  now = new Date()
) {
  return {
    status,
    lastMessageAt: now,
    waitingSince: status === 'OPEN' || status === 'IN_PROGRESS' ? now : null,
    resolvedAt: status === 'RESOLVED' ? now : null,
  };
}

export function isUnread(readAt: Date | null | undefined, lastMessageAt: Date) {
  return !readAt || readAt < lastMessageAt;
}
