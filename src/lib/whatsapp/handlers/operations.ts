import { randomUUID } from 'node:crypto';
import { format } from 'date-fns';
import { prisma } from '@/lib/prisma';
import { requireTransactionQuota } from '@/lib/subscription/enforce';
import { requireAccountWritable, requireCategoryWritable } from '@/lib/subscription/resource-lock';
import {
  applyPaymentAllocation,
  computeDebtStatus,
  createOpeningTransaction,
  debtDetailInclude,
  debtListInclude,
  debtPayableAmount,
  getDebtPaidTotal,
  parseDebtScheduleInput,
  removeOpeningTransaction,
  replaceDebtInstallments,
  resolveDebtPocket,
  resolveOpeningCategoryId,
  resyncInstallmentsFromPayments,
  serializeDebt,
} from '@/lib/debts';
import { ensureDebtSettlementCategories } from '@/lib/bootstrap-company';
import {
  removeLedgerForTransaction,
  resolvePocketForAccount,
  syncLedgerForTransaction,
} from '@/lib/allocation-pockets';
import { createWithInvoiceNumber, deriveInvoiceStatus, money } from '@/lib/invoices';
import { invoiceDetailInclude, parseInvoiceDraft } from '@/lib/invoice-api';
import { deliverInvoiceEmail } from '@/lib/invoice-email';
import type { WhatsAppActor } from '../auth';
import type { AiParseResult } from '../ai-parse';
import { formatRp, type FinanceAction } from '../types';
import { resolveExplicitReference } from './helpers';

const shortId = (id: string) => id.slice(0, 8);
const norm = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const dateKey = (value = new Date()) => format(value, 'yyyy-MM-dd');

async function resolveNamed<T extends { id: string; name: string }>(
  rows: T[],
  hint: string
): Promise<T | null> {
  const key = norm(hint);
  const exact = rows.find((row) => norm(row.name) === key);
  if (exact) return exact;
  const matches = rows.filter((row) => norm(row.name).includes(key) || key.includes(norm(row.name)));
  return matches.length === 1 ? matches[0] : null;
}

async function resolveAccount(companyId: string, hint?: string) {
  if (!hint) return null;
  return resolveNamed(
    await prisma.account.findMany({ where: { companyId }, orderBy: { sortOrder: 'asc' } }),
    hint
  );
}

async function resolveByReference<T extends { id: string }>(
  rows: Promise<T[]>,
  reference?: string
) {
  return reference ? resolveExplicitReference(await rows, reference) : null;
}

export function operationalFeature(intent: AiParseResult['intent']): 'debts' | 'invoicing' | null {
  if (/(contact|debt)/.test(intent)) return 'debts';
  if (/(customer|product|invoice)/.test(intent)) return 'invoicing';
  return null;
}

export function isOperationalWriteIntent(intent: AiParseResult['intent']) {
  return operationalFeature(intent) !== null &&
    /^(create|update|delete|record|settle|issue|cancel|send)_/.test(intent);
}

export function isSensitiveOperationalAction(action: FinanceAction) {
  return [
    'delete_contact', 'delete_debt', 'delete_debt_payment', 'delete_customer',
    'delete_product', 'delete_invoice', 'cancel_invoice', 'delete_invoice_payment',
  ].includes(action.kind);
}

export async function handleOperationalRead(actor: WhatsAppActor, parsed: AiParseResult) {
  if (parsed.intent === 'list_contacts') {
    const rows = await prisma.contact.findMany({ where: { companyId: actor.companyId }, include: { _count: { select: { debts: true } } }, orderBy: { name: 'asc' }, take: 20 });
    return rows.length ? `Kontak:\n${rows.map((r) => `• [${shortId(r.id)}] ${r.name}${r.phone ? ` · ${r.phone}` : ''} (${r._count.debts} utang/piutang)`).join('\n')}` : 'Belum ada kontak.';
  }
  if (parsed.intent === 'detail_contact') {
    const row = await resolveByReference(prisma.contact.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    return row ? `Kontak [${shortId(row.id)}]\n• ${row.name}\n• Telepon: ${row.phone || '-'}\n• Catatan: ${row.notes || '-'}` : 'ID kontak tidak ditemukan atau ambigu.';
  }
  if (parsed.intent === 'list_debts') {
    const rows = await prisma.debt.findMany({ where: { companyId: actor.companyId }, include: debtListInclude, orderBy: { createdAt: 'desc' }, take: 15 });
    return rows.length ? `Utang/piutang:\n${rows.map((raw) => { const r = serializeDebt(raw); return `• [${shortId(r.id)}] ${r.type} ${r.contact.name} · ${formatRp(r.remainingAmount)} tersisa · ${r.status}`; }).join('\n')}` : 'Belum ada utang/piutang.';
  }
  if (parsed.intent === 'detail_debt') {
    const row = await resolveByReference(prisma.debt.findMany({ where: { companyId: actor.companyId }, include: debtDetailInclude, take: 200 }), parsed.reference);
    if (!row) return 'ID utang/piutang tidak ditemukan atau ambigu.';
    const debt = serializeDebt(row);
    return `${debt.type} [${shortId(debt.id)}] ${debt.title}\n• Kontak: ${debt.contact.name}\n• Total: ${formatRp(debt.totalPayable)}\n• Dibayar: ${formatRp(debt.paidAmount)}\n• Sisa: ${formatRp(debt.remainingAmount)}\n• Status: ${debt.status}\n• Jatuh tempo: ${debt.dueDate ? format(debt.dueDate, 'yyyy-MM-dd') : '-'}`;
  }
  if (parsed.intent === 'list_customers') {
    const rows = await prisma.customer.findMany({ where: { companyId: actor.companyId }, orderBy: { name: 'asc' }, take: 20 });
    return rows.length ? `Pelanggan:\n${rows.map((r) => `• [${shortId(r.id)}] ${r.name}${r.email ? ` · ${r.email}` : ''}${r.isActive ? '' : ' (nonaktif)'}`).join('\n')}` : 'Belum ada pelanggan.';
  }
  if (parsed.intent === 'detail_customer') {
    const row = await resolveByReference(prisma.customer.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    return row ? `Pelanggan [${shortId(row.id)}]\n• ${row.name}\n• Email: ${row.email || '-'}\n• Telepon: ${row.phone || '-'}\n• Status: ${row.isActive ? 'Aktif' : 'Nonaktif'}` : 'ID pelanggan tidak ditemukan atau ambigu.';
  }
  if (parsed.intent === 'list_products') {
    const rows = await prisma.product.findMany({ where: { companyId: actor.companyId }, orderBy: { name: 'asc' }, take: 20 });
    return rows.length ? `Produk:\n${rows.map((r) => `• [${shortId(r.id)}] ${r.name} · ${formatRp(r.unitPrice.toNumber())}${r.isActive ? '' : ' (nonaktif)'}`).join('\n')}` : 'Belum ada produk.';
  }
  if (parsed.intent === 'detail_product') {
    const row = await resolveByReference(prisma.product.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    return row ? `Produk [${shortId(row.id)}]\n• ${row.name}\n• Harga: ${formatRp(row.unitPrice.toNumber())}\n• SKU: ${row.sku || '-'}\n• Status: ${row.isActive ? 'Aktif' : 'Nonaktif'}` : 'ID produk tidak ditemukan atau ambigu.';
  }
  if (parsed.intent === 'list_invoices') {
    const rows = await prisma.invoice.findMany({ where: { companyId: actor.companyId }, orderBy: { createdAt: 'desc' }, take: 15 });
    return rows.length ? `Invoice:\n${rows.map((r) => `• [${shortId(r.id)}] ${r.invoiceNumber} · ${r.customerName} · ${formatRp(r.balanceDue.toNumber())} sisa · ${r.status}`).join('\n')}` : 'Belum ada invoice.';
  }
  if (parsed.intent === 'detail_invoice') {
    const row = await resolveByReference(prisma.invoice.findMany({ where: { companyId: actor.companyId }, include: { items: { orderBy: { lineNumber: 'asc' } } }, take: 200 }), parsed.reference);
    return row ? `Invoice [${shortId(row.id)}] ${row.invoiceNumber}\n• Pelanggan: ${row.customerName}\n• Status: ${row.status}\n• Total: ${formatRp(row.totalAmount.toNumber())}\n• Sisa: ${formatRp(row.balanceDue.toNumber())}\n• Versi: ${row.version}\n${row.items.map((i) => `  - ${i.productName} ${i.quantity.toString()} x ${formatRp(i.unitPrice.toNumber())}`).join('\n')}` : 'ID invoice tidak ditemukan atau ambigu.';
  }
  return null;
}

export async function prepareOperationalAction(
  actor: WhatsAppActor,
  parsed: AiParseResult,
  messageId?: string
): Promise<{ action?: FinanceAction; reply: string }> {
  const confirm = (action: FinanceAction, lines: string[]) => ({
    action,
    reply: `Preview:\n${lines.map((line) => `• ${line}`).join('\n')}\n\nBalas *YA* untuk lanjut atau *BATAL*.`,
  });
  if (parsed.intent === 'create_contact' || parsed.intent === 'create_customer') {
    if (!parsed.name || parsed.name.length < 2) return { reply: 'Nama minimal 2 karakter.' };
    const action: FinanceAction = parsed.intent === 'create_contact'
      ? { kind: 'create_contact', name: parsed.name, phone: parsed.phone }
      : { kind: 'create_customer', name: parsed.name, email: parsed.email, phone: parsed.phone, address: parsed.address };
    return confirm(action, [`Tambah ${parsed.intent === 'create_contact' ? 'kontak' : 'pelanggan'}: ${parsed.name}`, parsed.email ? `Email: ${parsed.email}` : 'Tanpa email']);
  }
  if (parsed.intent === 'update_contact' || parsed.intent === 'delete_contact') {
    const row = await resolveByReference(prisma.contact.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    if (!row) return { reply: 'ID kontak tidak ditemukan atau ambigu.' };
    if (parsed.intent === 'delete_contact') return confirm({ kind: 'delete_contact', contactId: row.id }, [`HAPUS kontak ${row.name}`, 'Dilanjutkan dengan OTP email']);
    if (!parsed.name && !parsed.phone) return { reply: 'Sebutkan perubahan nama atau telepon.' };
    return confirm({ kind: 'update_contact', contactId: row.id, name: parsed.name, phone: parsed.phone }, [`Ubah kontak ${row.name}`, parsed.name ? `Nama: ${parsed.name}` : `Telepon: ${parsed.phone}`]);
  }
  if (parsed.intent === 'update_customer' || parsed.intent === 'delete_customer') {
    const row = await resolveByReference(prisma.customer.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    if (!row) return { reply: 'ID pelanggan tidak ditemukan atau ambigu.' };
    if (parsed.intent === 'delete_customer') return confirm({ kind: 'delete_customer', customerId: row.id }, [`NONAKTIFKAN pelanggan ${row.name}`, 'Dilanjutkan dengan OTP email']);
    if (!parsed.name && !parsed.email && !parsed.phone) return { reply: 'Sebutkan perubahan nama, email, atau telepon.' };
    return confirm({ kind: 'update_customer', customerId: row.id, name: parsed.name, email: parsed.email, phone: parsed.phone }, [`Ubah pelanggan ${row.name}`]);
  }
  if (parsed.intent === 'update_product' || parsed.intent === 'delete_product') {
    const row = await resolveByReference(prisma.product.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    if (!row) return { reply: 'ID produk tidak ditemukan atau ambigu.' };
    if (parsed.intent === 'delete_product') return confirm({ kind: 'delete_product', productId: row.id }, [`NONAKTIFKAN produk ${row.name}`, 'Dilanjutkan dengan OTP email']);
    if (!parsed.name && parsed.amount === undefined) return { reply: 'Sebutkan perubahan nama atau harga.' };
    return confirm({ kind: 'update_product', productId: row.id, name: parsed.name, unitPrice: parsed.amount }, [`Ubah produk ${row.name}`, parsed.name ? `Nama: ${parsed.name}` : `Harga: ${formatRp(parsed.amount || 0)}`]);
  }
  if (parsed.intent === 'create_product') {
    if (!parsed.name || !parsed.amount || parsed.amount <= 0) return { reply: 'Format: tambah produk Kopi harga 20rb' };
    return confirm({ kind: 'create_product', name: parsed.name, unitPrice: parsed.amount, sku: parsed.description }, [`Produk: ${parsed.name}`, `Harga: ${formatRp(parsed.amount)}`]);
  }
  if (parsed.intent === 'create_debt') {
    if (!parsed.debtType || !parsed.name || !parsed.amount || !parsed.account) return { reply: parsed.clarifyQuestion || 'Format: catat utang 1jt ke Budi dari BCA jatuh tempo 2026-08-01' };
    const [contact, account] = await Promise.all([
      resolveNamed(await prisma.contact.findMany({ where: { companyId: actor.companyId } }), parsed.name),
      resolveAccount(actor.companyId, parsed.account),
    ]);
    if (!contact) return { reply: 'Kontak tidak ditemukan atau namanya ambigu. Tambah kontak terlebih dahulu.' };
    if (!account) return { reply: 'Rekening tidak ditemukan atau namanya ambigu.' };
    const action: FinanceAction = { kind: 'create_debt', debtType: parsed.debtType, contactId: contact.id, contactName: contact.name, accountId: account.id, accountName: account.name, amount: parsed.amount, title: parsed.description || `${parsed.debtType === 'UTANG' ? 'Utang' : 'Piutang'} ${contact.name}`, issueDate: dateKey(), ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {}) };
    return confirm(action, [`${parsed.debtType} ${contact.name}`, formatRp(parsed.amount), `Rekening: ${account.name}`, `Jatuh tempo: ${parsed.dueDate || '-'}`]);
  }
  if (parsed.intent === 'record_debt_payment' || parsed.intent === 'settle_debt') {
    const debt = await resolveByReference(prisma.debt.findMany({ where: { companyId: actor.companyId }, include: { contact: true, payments: true }, take: 200 }), parsed.reference);
    const account = await resolveAccount(actor.companyId, parsed.account);
    if (!debt) return { reply: 'ID utang/piutang tidak ditemukan atau ambigu.' };
    if (!account) return { reply: 'Rekening pembayaran tidak ditemukan atau ambigu.' };
    const remaining = debtPayableAmount(debt) - debt.payments.reduce((sum, p) => sum + p.amount, 0);
    const settle = parsed.intent === 'settle_debt';
    if (!settle && (!parsed.amount || parsed.amount <= 0)) return { reply: 'Sebutkan nominal pembayaran.' };
    const amount = settle ? remaining : parsed.amount;
    return confirm({ kind: 'record_debt_payment', debtId: debt.id, amount, settleRemaining: settle, accountId: account.id, accountName: account.name, date: dateKey() }, [`Bayar ${debt.type} ${debt.contact.name}`, formatRp(amount || 0), `Rekening: ${account.name}`]);
  }
  if (parsed.intent === 'delete_debt' || parsed.intent === 'update_debt') {
    const debt = await resolveByReference(prisma.debt.findMany({ where: { companyId: actor.companyId }, include: { contact: true }, take: 200 }), parsed.reference);
    if (!debt) return { reply: 'ID utang/piutang tidak ditemukan atau ambigu.' };
    if (parsed.intent === 'delete_debt') return confirm({ kind: 'delete_debt', debtId: debt.id }, [`HAPUS ${debt.type} ${debt.contact.name}`, 'Semua pembayaran terkait ikut dihapus', 'Dilanjutkan dengan OTP email']);
    if (!parsed.name && !parsed.dueDate) return { reply: 'WhatsApp hanya mendukung perubahan judul atau jatuh tempo; perubahan lain tersedia di web.' };
    return confirm({ kind: 'update_debt', debtId: debt.id, title: parsed.name, dueDate: parsed.dueDate || undefined }, [`Ubah ${debt.type} ${debt.contact.name}`, parsed.name ? `Judul: ${parsed.name}` : `Jatuh tempo: ${parsed.dueDate}`]);
  }
  if (parsed.intent === 'delete_debt_payment') {
    const debt = await resolveByReference(prisma.debt.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    if (!debt || !parsed.description) return { reply: 'Format: hapus pembayaran utang ID_UTANG ID_PEMBAYARAN' };
    const payment = await resolveByReference(prisma.debtPayment.findMany({ where: { debtId: debt.id, companyId: actor.companyId }, take: 200 }), parsed.description);
    if (!payment) return { reply: 'ID pembayaran tidak ditemukan atau ambigu.' };
    return confirm({ kind: 'delete_debt_payment', debtId: debt.id, paymentId: payment.id }, [`HAPUS pembayaran ${formatRp(payment.amount)}`, 'Dilanjutkan dengan OTP email']);
  }
  if (parsed.intent === 'create_invoice') {
    if (!parsed.name || !parsed.items?.length) return { reply: 'Format: buat invoice untuk Budi item Kopi 2 x 20rb' };
    const customer = await resolveNamed(await prisma.customer.findMany({ where: { companyId: actor.companyId, isActive: true } }), parsed.name);
    if (!customer) return { reply: 'Pelanggan tidak ditemukan atau namanya ambigu.' };
    const products = await prisma.product.findMany({ where: { companyId: actor.companyId, isActive: true } });
    const items = parsed.items.map((item) => {
      const product = products.find((p) => norm(p.name) === norm(item.name));
      return { productId: product?.id, productName: product?.name || item.name, quantity: item.quantity, unitPrice: item.unitPrice };
    });
    const issueDate = dateKey();
    const due = new Date(); due.setDate(due.getDate() + 14);
    return confirm({ kind: 'create_invoice', customerId: customer.id, customerName: customer.name, issueDate, dueDate: dateKey(due), items }, [`Pelanggan: ${customer.name}`, ...items.map((i) => `${i.productName} ${i.quantity} x ${formatRp(i.unitPrice)}`), `Total: ${formatRp(items.reduce((s, i) => s + i.quantity * i.unitPrice, 0))}`]);
  }
  if (parsed.intent === 'update_invoice') {
    const invoice = await resolveByReference(prisma.invoice.findMany({ where: { companyId: actor.companyId }, include: { items: true }, take: 200 }), parsed.reference);
    if (!invoice) return { reply: 'ID invoice tidak ditemukan atau ambigu.' };
    if (invoice.status !== 'DRAFT') return { reply: 'Hanya draft invoice yang dapat diubah.' };
    const customer = parsed.name
      ? await resolveNamed(await prisma.customer.findMany({ where: { companyId: actor.companyId, isActive: true } }), parsed.name)
      : invoice.customerId
        ? await prisma.customer.findFirst({ where: { id: invoice.customerId, companyId: actor.companyId, isActive: true } })
        : null;
    if (!customer) return { reply: 'Pelanggan tidak ditemukan atau sudah nonaktif.' };
    const products = await prisma.product.findMany({ where: { companyId: actor.companyId, isActive: true } });
    const items = parsed.items?.length
      ? parsed.items.map((item) => {
          const product = products.find((p) => norm(p.name) === norm(item.name));
          return { productId: product?.id, productName: product?.name || item.name, quantity: item.quantity, unitPrice: item.unitPrice };
        })
      : invoice.items.map((item) => ({ productId: item.productId || undefined, productName: item.productName, quantity: item.quantity.toNumber(), unitPrice: item.unitPrice.toNumber() }));
    const dueDate = parsed.dueDate || format(invoice.dueDate, 'yyyy-MM-dd');
    return confirm({ kind: 'update_invoice', invoiceId: invoice.id, version: invoice.version, customerId: customer.id, issueDate: format(invoice.issueDate, 'yyyy-MM-dd'), dueDate, items }, [`Ubah draft ${invoice.invoiceNumber}`, `Pelanggan: ${customer.name}`, `${items.length} item`, `Versi: ${invoice.version}`]);
  }
  if (['issue_invoice', 'cancel_invoice', 'delete_invoice', 'send_invoice_email', 'record_invoice_payment'].includes(parsed.intent)) {
    const invoice = await resolveByReference(prisma.invoice.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    if (!invoice) return { reply: 'ID invoice tidak ditemukan atau ambigu.' };
    if (parsed.intent === 'issue_invoice') return confirm({ kind: 'issue_invoice', invoiceId: invoice.id, version: invoice.version }, [`Terbitkan ${invoice.invoiceNumber}`, `Versi: ${invoice.version}`]);
    if (parsed.intent === 'cancel_invoice') return confirm({ kind: 'cancel_invoice', invoiceId: invoice.id, version: invoice.version }, [`BATALKAN ${invoice.invoiceNumber}`, 'Dilanjutkan dengan OTP email']);
    if (parsed.intent === 'delete_invoice') return confirm({ kind: 'delete_invoice', invoiceId: invoice.id, version: invoice.version }, [`HAPUS draft ${invoice.invoiceNumber}`, 'Dilanjutkan dengan OTP email']);
    if (parsed.intent === 'send_invoice_email') return confirm({ kind: 'send_invoice_email', invoiceId: invoice.id }, [`Kirim ${invoice.invoiceNumber} ke ${invoice.customerEmail || '(email belum ada)'}`]);
    if (!parsed.amount || !parsed.account) return { reply: 'Format: bayar invoice ID 100rb dari BCA' };
    const account = await resolveAccount(actor.companyId, parsed.account);
    if (!account) return { reply: 'Rekening penerima tidak ditemukan atau ambigu.' };
    return confirm({ kind: 'record_invoice_payment', invoiceId: invoice.id, version: invoice.version, amount: parsed.amount, accountId: account.id, accountName: account.name, paymentDate: dateKey(), idempotencyKey: `wa:${messageId || randomUUID()}` }, [`Bayar ${invoice.invoiceNumber}`, formatRp(parsed.amount), `Rekening: ${account.name}`, `Versi: ${invoice.version}`]);
  }
  if (parsed.intent === 'delete_invoice_payment') {
    const invoice = await resolveByReference(prisma.invoice.findMany({ where: { companyId: actor.companyId }, take: 200 }), parsed.reference);
    if (!invoice || !parsed.description) return { reply: 'Format: hapus pembayaran invoice ID_INVOICE ID_PEMBAYARAN' };
    const allocation = await resolveByReference(prisma.invoicePaymentAllocation.findMany({ where: { invoiceId: invoice.id, companyId: actor.companyId }, include: { payment: true }, take: 200 }), parsed.description);
    if (!allocation) return { reply: 'ID pembayaran tidak ditemukan atau ambigu.' };
    return confirm({ kind: 'delete_invoice_payment', invoiceId: invoice.id, paymentId: allocation.paymentId, version: invoice.version }, [`HAPUS pembayaran ${formatRp(allocation.payment.amount.toNumber())}`, `Versi invoice: ${invoice.version}`, 'Dilanjutkan dengan OTP email']);
  }
  return { reply: parsed.clarifyQuestion || 'Perintah operasional belum lengkap atau belum didukung.' };
}

async function checkTransactionWrite(companyId: string, accountId: string, categoryId?: string) {
  const [quota, account, category] = await Promise.all([
    requireTransactionQuota(companyId),
    requireAccountWritable(companyId, accountId),
    categoryId ? requireCategoryWritable(companyId, categoryId) : null,
  ]);
  return quota || account || category;
}

export async function executeOperationalAction(
  actor: WhatsAppActor,
  action: FinanceAction
): Promise<{ ok: boolean; reply: string; resourceId?: string }> {
  if (action.kind === 'create_contact') {
    if (action.name.trim().length < 2) return { ok: false, reply: 'Nama kontak minimal 2 karakter.' };
    const row = await prisma.contact.create({ data: { companyId: actor.companyId, name: action.name.trim(), phone: action.phone?.trim() || null, notes: action.notes?.trim() || null } });
    return { ok: true, reply: `Kontak ${row.name} ditambahkan ✅`, resourceId: row.id };
  }
  if (action.kind === 'create_customer') {
    const email = action.email?.trim().toLowerCase() || null;
    if (action.name.trim().length < 2 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { ok: false, reply: 'Nama atau email pelanggan tidak valid.' };
    if (email && await prisma.customer.findFirst({ where: { companyId: actor.companyId, email: { equals: email, mode: 'insensitive' } } })) return { ok: false, reply: 'Email pelanggan sudah digunakan.' };
    const row = await prisma.customer.create({ data: { companyId: actor.companyId, name: action.name.trim(), email, phone: action.phone?.trim() || null, address: action.address?.trim() || null } });
    return { ok: true, reply: `Pelanggan ${row.name} ditambahkan ✅`, resourceId: row.id };
  }
  if (action.kind === 'create_product') {
    if (action.name.trim().length < 2 || !Number.isFinite(action.unitPrice) || action.unitPrice < 0) return { ok: false, reply: 'Nama atau harga produk tidak valid.' };
    const row = await prisma.product.create({ data: { companyId: actor.companyId, name: action.name.trim(), sku: action.sku?.trim().toUpperCase() || null, unit: action.unit?.trim() || null, unitPrice: money(action.unitPrice), taxRate: 0 } });
    return { ok: true, reply: `Produk ${row.name} ditambahkan ✅`, resourceId: row.id };
  }
  if (action.kind === 'update_contact') {
    const existing = await prisma.contact.findFirst({ where: { id: action.contactId, companyId: actor.companyId } });
    if (!existing) return { ok: false, reply: 'Kontak tidak ditemukan.' };
    const name = action.name?.trim() || existing.name;
    if (name.length < 2) return { ok: false, reply: 'Nama kontak minimal 2 karakter.' };
    const row = await prisma.contact.update({ where: { id: existing.id }, data: { name, ...(action.phone !== undefined ? { phone: action.phone.trim() || null } : {}), ...(action.notes !== undefined ? { notes: action.notes.trim() || null } : {}) } });
    return { ok: true, reply: `Kontak ${row.name} diperbarui ✅`, resourceId: row.id };
  }
  if (action.kind === 'update_customer') {
    const existing = await prisma.customer.findFirst({ where: { id: action.customerId, companyId: actor.companyId } });
    if (!existing) return { ok: false, reply: 'Pelanggan tidak ditemukan.' };
    const name = action.name?.trim() || existing.name;
    const email = action.email !== undefined ? action.email.trim().toLowerCase() || null : existing.email;
    if (name.length < 2 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { ok: false, reply: 'Nama atau email tidak valid.' };
    if (email && await prisma.customer.findFirst({ where: { companyId: actor.companyId, id: { not: existing.id }, email: { equals: email, mode: 'insensitive' } } })) return { ok: false, reply: 'Email pelanggan sudah digunakan.' };
    const row = await prisma.customer.update({ where: { id: existing.id }, data: { name, email, ...(action.phone !== undefined ? { phone: action.phone.trim() || null } : {}), ...(action.address !== undefined ? { address: action.address.trim() || null } : {}) } });
    return { ok: true, reply: `Pelanggan ${row.name} diperbarui ✅`, resourceId: row.id };
  }
  if (action.kind === 'update_product') {
    const existing = await prisma.product.findFirst({ where: { id: action.productId, companyId: actor.companyId } });
    if (!existing) return { ok: false, reply: 'Produk tidak ditemukan.' };
    const name = action.name?.trim() || existing.name;
    const unitPrice = action.unitPrice === undefined ? existing.unitPrice : money(action.unitPrice);
    if (name.length < 2 || unitPrice.isNegative()) return { ok: false, reply: 'Nama atau harga produk tidak valid.' };
    const row = await prisma.product.update({ where: { id: existing.id }, data: { name, unitPrice, ...(action.sku !== undefined ? { sku: action.sku.trim().toUpperCase() || null } : {}), ...(action.unit !== undefined ? { unit: action.unit.trim() || null } : {}) } });
    return { ok: true, reply: `Produk ${row.name} diperbarui ✅`, resourceId: row.id };
  }
  if (action.kind === 'update_debt') {
    const existing = await prisma.debt.findFirst({ where: { id: action.debtId, companyId: actor.companyId } });
    if (!existing || existing.status === 'CANCELED') return { ok: false, reply: 'Utang/piutang tidak ditemukan atau sudah dibatalkan.' };
    const title = action.title?.trim() || existing.title;
    if (title.length < 2) return { ok: false, reply: 'Judul minimal 2 karakter.' };
    const dueDate = action.dueDate ? new Date(action.dueDate) : existing.dueDate;
    if (action.dueDate && Number.isNaN(dueDate?.getTime())) return { ok: false, reply: 'Tanggal jatuh tempo tidak valid.' };
    const row = await prisma.debt.update({ where: { id: existing.id }, data: { title, dueDate } });
    return { ok: true, reply: `${row.type} diperbarui ✅`, resourceId: row.id };
  }
  if (action.kind === 'create_debt') {
    const [contact, account] = await Promise.all([
      prisma.contact.findFirst({ where: { id: action.contactId, companyId: actor.companyId } }),
      prisma.account.findFirst({ where: { id: action.accountId, companyId: actor.companyId } }),
    ]);
    if (!contact || !account) return { ok: false, reply: 'Kontak atau rekening tidak lagi valid.' };
    const categoryId = await resolveOpeningCategoryId(actor.companyId, action.debtType);
    const violation = await checkTransactionWrite(actor.companyId, account.id, categoryId);
    if (violation) return { ok: false, reply: violation.message };
    const issueDate = new Date(action.issueDate);
    const schedule = parseDebtScheduleInput({ amount: action.amount, issueDate, dueDate: action.dueDate ? new Date(action.dueDate) : null });
    const debt = await prisma.$transaction(async (db) => {
      const opening = await createOpeningTransaction(db, { companyId: actor.companyId, userId: actor.userId, debtType: action.debtType, title: action.title, contactName: contact.name, amount: action.amount, issueDate, accountId: account.id, categoryId });
      const row = await db.debt.create({ data: { companyId: actor.companyId, contactId: contact.id, type: action.debtType, title: action.title, description: '', amount: action.amount, totalPayable: schedule.totalPayable, totalInterest: 0, issueDate, dueDate: schedule.dueDate, status: 'OPEN', accountId: account.id, openingTransactionId: opening.id, createdById: actor.userId } });
      await replaceDebtInstallments(db, row.id, schedule.installments);
      return row;
    });
    return { ok: true, reply: `${action.debtType} ${formatRp(action.amount)} dicatat ✅`, resourceId: debt.id };
  }
  if (action.kind === 'record_debt_payment') {
    const debt = await prisma.debt.findFirst({ where: { id: action.debtId, companyId: actor.companyId }, include: { contact: true } });
    if (!debt || ['CANCELED', 'PAID'].includes(debt.status)) return { ok: false, reply: 'Utang/piutang tidak dapat menerima pembayaran.' };
    const paid = await getDebtPaidTotal(debt.id);
    const remaining = Math.max(0, debtPayableAmount(debt) - paid);
    const amount = action.settleRemaining ? remaining : action.amount || 0;
    if (amount <= 0 || amount > remaining + 0.01) return { ok: false, reply: 'Nominal pembayaran tidak valid atau melebihi sisa.' };
    const categories = await ensureDebtSettlementCategories(actor.companyId);
    const categoryId = debt.type === 'UTANG' ? categories.expenseCategoryId : categories.incomeCategoryId;
    const violation = await checkTransactionWrite(actor.companyId, action.accountId, categoryId);
    if (violation) return { ok: false, reply: violation.message };
    const pocket = await resolveDebtPocket(prisma, { companyId: actor.companyId, accountId: action.accountId });
    if (!pocket.ok) return { ok: false, reply: pocket.error };
    const payment = await prisma.$transaction(async (db) => {
      const tx = await db.transaction.create({ data: { companyId: actor.companyId, createdById: actor.userId, date: new Date(action.date), amount, description: `${debt.type === 'UTANG' ? 'Bayar utang' : 'Terima piutang'}: ${debt.title} · ${debt.contact.name}`, type: debt.type === 'UTANG' ? 'EXPENSE' : 'INCOME', categoryId, accountId: action.accountId, allocationCategoryId: pocket.allocationCategoryId } });
      await removeLedgerForTransaction(db, tx.id);
      const allocation = await applyPaymentAllocation(db, debt.id, amount);
      const row = await db.debtPayment.create({ data: { debtId: debt.id, companyId: actor.companyId, amount, date: new Date(action.date), accountId: action.accountId, installmentId: allocation.primaryInstallmentId, transactionId: tx.id, createdById: actor.userId } });
      await db.debt.update({ where: { id: debt.id }, data: { status: computeDebtStatus(debtPayableAmount(debt), paid + amount) } });
      return row;
    });
    return { ok: true, reply: `Pembayaran ${formatRp(amount)} dicatat ✅`, resourceId: payment.id };
  }
  if (action.kind === 'create_invoice') {
    const body = { customerId: action.customerId, issueDate: action.issueDate, dueDate: action.dueDate, items: action.items.map((i) => ({ productId: i.productId, productName: i.productName, quantity: i.quantity, unitPrice: i.unitPrice })) };
    const invoice = await prisma.$transaction(async (db) => {
      const draft = await parseInvoiceDraft(db, actor.companyId, body);
      return createWithInvoiceNumber(db, { companyId: actor.companyId, issueDate: draft.issueDate }, (invoiceNumber) => db.invoice.create({ data: { companyId: actor.companyId, createdById: actor.userId, invoiceNumber, customerId: draft.customerId, customerName: draft.customerName, customerEmail: draft.customerEmail, customerPhone: draft.customerPhone, customerAddress: draft.customerAddress, customerTaxId: draft.customerTaxId, issueDate: draft.issueDate, dueDate: draft.dueDate, currency: draft.currency, subtotal: draft.subtotal, discountAmount: draft.discountAmount, taxAmount: draft.taxAmount, totalAmount: draft.totalAmount, balanceDue: draft.balanceDue, notes: draft.notes, terms: draft.terms, items: { create: draft.items } }, include: invoiceDetailInclude }));
    });
    return { ok: true, reply: `Draft invoice ${invoice.invoiceNumber} dibuat ✅`, resourceId: invoice.id };
  }
  if (action.kind === 'update_invoice') {
    const updatedInvoice = await prisma.$transaction(async (db) => {
      const current = await db.invoice.findFirst({ where: { id: action.invoiceId, companyId: actor.companyId }, select: { status: true, version: true, invoiceNumber: true } });
      if (!current || current.status !== 'DRAFT') throw new Error('Draft invoice tidak ditemukan');
      if (current.version !== action.version) throw new Error('Invoice berubah; muat ulang');
      const draft = await parseInvoiceDraft(db, actor.companyId, { customerId: action.customerId, issueDate: action.issueDate, dueDate: action.dueDate, items: action.items });
      const updated = await db.invoice.updateMany({ where: { id: action.invoiceId, companyId: actor.companyId, status: 'DRAFT', version: action.version }, data: { customerId: draft.customerId, customerName: draft.customerName, customerEmail: draft.customerEmail, customerPhone: draft.customerPhone, customerAddress: draft.customerAddress, customerTaxId: draft.customerTaxId, issueDate: draft.issueDate, dueDate: draft.dueDate, subtotal: draft.subtotal, discountAmount: draft.discountAmount, taxAmount: draft.taxAmount, totalAmount: draft.totalAmount, paidAmount: 0, balanceDue: draft.balanceDue, notes: draft.notes, terms: draft.terms, version: { increment: 1 } } });
      if (updated.count !== 1) throw new Error('Invoice berubah; muat ulang');
      await db.invoiceItem.deleteMany({ where: { invoiceId: action.invoiceId, companyId: actor.companyId } });
      await db.invoiceItem.createMany({ data: draft.items.map((item) => ({ ...item, invoiceId: action.invoiceId })) });
      return current.invoiceNumber;
    });
    return { ok: true, reply: `Draft ${updatedInvoice} diperbarui ✅`, resourceId: action.invoiceId };
  }
  if (action.kind === 'issue_invoice' || action.kind === 'cancel_invoice' || action.kind === 'delete_invoice') {
    const current = await prisma.invoice.findFirst({ where: { id: action.invoiceId, companyId: actor.companyId }, select: { status: true, version: true, paidAmount: true, invoiceNumber: true, _count: { select: { items: true } } } });
    if (!current) return { ok: false, reply: 'Invoice tidak ditemukan.' };
    if (current.version !== action.version) return { ok: false, reply: 'Invoice berubah; muat detail terbaru lalu ulangi.' };
    if (action.kind === 'delete_invoice') {
      if (current.status !== 'DRAFT') return { ok: false, reply: 'Hanya draft yang dapat dihapus.' };
      const deleted = await prisma.invoice.deleteMany({ where: { id: action.invoiceId, companyId: actor.companyId, status: 'DRAFT', version: action.version } });
      return deleted.count === 1 ? { ok: true, reply: 'Draft invoice dihapus ✅', resourceId: action.invoiceId } : { ok: false, reply: 'Invoice berubah; ulangi dari detail terbaru.' };
    }
    if (action.kind === 'issue_invoice') {
      if (current.status !== 'DRAFT' || current._count.items === 0) return { ok: false, reply: 'Hanya draft berisi item yang dapat diterbitkan.' };
      const updated = await prisma.invoice.updateMany({ where: { id: action.invoiceId, companyId: actor.companyId, status: 'DRAFT', version: action.version }, data: { status: 'SENT', sentAt: new Date(), version: { increment: 1 } } });
      return updated.count === 1 ? { ok: true, reply: `${current.invoiceNumber} diterbitkan ✅`, resourceId: action.invoiceId } : { ok: false, reply: 'Invoice berubah; ulangi.' };
    }
    if (current.status === 'CANCELED' || current.status === 'PAID' || current.paidAmount.greaterThan(0)) return { ok: false, reply: 'Invoice tidak dapat dibatalkan; hapus pembayaran terlebih dahulu.' };
    const updated = await prisma.invoice.updateMany({ where: { id: action.invoiceId, companyId: actor.companyId, version: action.version, paidAmount: 0, status: { notIn: ['CANCELED', 'PAID'] } }, data: { status: 'CANCELED', canceledAt: new Date(), version: { increment: 1 } } });
    return updated.count === 1 ? { ok: true, reply: `${current.invoiceNumber} dibatalkan ✅`, resourceId: action.invoiceId } : { ok: false, reply: 'Invoice berubah; ulangi.' };
  }
  if (action.kind === 'record_invoice_payment') {
    const violation = await checkTransactionWrite(actor.companyId, action.accountId);
    if (violation) return { ok: false, reply: violation.message };
    const result = await prisma.$transaction(async (db) => {
      const invoice = await db.invoice.findFirst({ where: { id: action.invoiceId, companyId: actor.companyId }, select: { invoiceNumber: true, status: true, version: true, totalAmount: true, paidAmount: true, balanceDue: true, dueDate: true } });
      if (!invoice || !['SENT', 'PARTIAL', 'OVERDUE'].includes(invoice.status)) throw new Error('Invoice tidak dapat menerima pembayaran');
      if (invoice.version !== action.version) throw new Error('Invoice berubah; muat ulang');
      const amount = money(action.amount);
      if (!amount.greaterThan(0) || amount.greaterThan(invoice.balanceDue)) throw new Error('Pembayaran melebihi sisa tagihan');
      if (await db.invoicePayment.findFirst({ where: { companyId: actor.companyId, idempotencyKey: action.idempotencyKey } })) throw new Error('Pembayaran ini sudah diproses');
      const pocket = await resolvePocketForAccount(db, { companyId: actor.companyId, accountId: action.accountId });
      if (!pocket.ok) throw new Error(pocket.error);
      let category = await db.category.findFirst({ where: { companyId: actor.companyId, name: 'Penjualan / Omzet', type: 'INCOME' } });
      category ||= await db.category.create({ data: { companyId: actor.companyId, name: 'Penjualan / Omzet', type: 'INCOME', icon: 'ShoppingBag', color: '#10b981' } });
      const tx = await db.transaction.create({ data: { companyId: actor.companyId, createdById: actor.userId, date: new Date(action.paymentDate), amount: amount.toNumber(), description: `Pembayaran invoice ${invoice.invoiceNumber}`, type: 'INCOME', categoryId: category.id, accountId: action.accountId, allocationCategoryId: pocket.allocationCategoryId } });
      await syncLedgerForTransaction(db, tx);
      const payment = await db.invoicePayment.create({ data: { companyId: actor.companyId, createdById: actor.userId, amount, paymentDate: new Date(action.paymentDate), idempotencyKey: action.idempotencyKey, accountId: action.accountId, allocationCategoryId: pocket.allocationCategoryId, transactionId: tx.id, allocations: { create: { companyId: actor.companyId, invoiceId: action.invoiceId, amount } } } });
      const paidAmount = money(invoice.paidAmount.plus(amount));
      const status = deriveInvoiceStatus({ currentStatus: invoice.status as never, totalAmount: invoice.totalAmount, paidAmount, dueDate: invoice.dueDate });
      const updated = await db.invoice.updateMany({ where: { id: action.invoiceId, companyId: actor.companyId, version: action.version, balanceDue: { gte: amount } }, data: { paidAmount, balanceDue: money(invoice.totalAmount.minus(paidAmount)), status, paidAt: status === 'PAID' ? new Date(action.paymentDate) : null, version: { increment: 1 } } });
      if (updated.count !== 1) throw new Error('Invoice berubah; muat ulang');
      return payment;
    });
    return { ok: true, reply: `Pembayaran invoice ${formatRp(action.amount)} dicatat ✅`, resourceId: result.id };
  }
  if (action.kind === 'send_invoice_email') {
    const result = await deliverInvoiceEmail({ companyId: actor.companyId, invoiceId: action.invoiceId, kind: 'INVOICE', idempotencyKey: `invoice-send:${action.invoiceId}` });
    return result.sent ? { ok: true, reply: result.duplicate ? 'Invoice sudah pernah dikirim ✅' : 'Invoice dikirim lewat email ✅', resourceId: action.invoiceId } : { ok: false, reply: result.error || 'Email invoice gagal dikirim.' };
  }
  if (action.kind === 'delete_contact') {
    const row = await prisma.contact.findFirst({ where: { id: action.contactId, companyId: actor.companyId } });
    if (!row) return { ok: false, reply: 'Kontak tidak ditemukan.' };
    if (await prisma.debt.count({ where: { contactId: row.id, companyId: actor.companyId, status: { in: ['OPEN', 'PARTIAL'] } } })) return { ok: false, reply: 'Kontak masih memiliki utang/piutang aktif.' };
    await prisma.contact.delete({ where: { id: row.id } });
    return { ok: true, reply: 'Kontak dihapus ✅', resourceId: row.id };
  }
  if (action.kind === 'delete_debt') {
    const row = await prisma.debt.findFirst({ where: { id: action.debtId, companyId: actor.companyId }, include: { payments: true } });
    if (!row) return { ok: false, reply: 'Utang/piutang tidak ditemukan.' };
    await prisma.$transaction(async (db) => {
      for (const payment of row.payments) if (payment.transactionId) { await removeLedgerForTransaction(db, payment.transactionId); await db.transaction.deleteMany({ where: { id: payment.transactionId, companyId: actor.companyId } }); }
      await db.debtPayment.deleteMany({ where: { debtId: row.id, companyId: actor.companyId } });
      await db.debtInstallment.deleteMany({ where: { debtId: row.id } });
      await db.debt.update({ where: { id: row.id }, data: { openingTransactionId: null } });
      await removeOpeningTransaction(db, row.openingTransactionId);
      await db.debt.delete({ where: { id: row.id } });
    });
    return { ok: true, reply: 'Utang/piutang dihapus ✅', resourceId: row.id };
  }
  if (action.kind === 'delete_customer' || action.kind === 'delete_product') {
    const model = action.kind === 'delete_customer' ? prisma.customer : prisma.product;
    const id = action.kind === 'delete_customer' ? action.customerId : action.productId;
    const result = await (model as typeof prisma.customer).updateMany({ where: { id, companyId: actor.companyId }, data: { isActive: false } });
    return result.count ? { ok: true, reply: `${action.kind === 'delete_customer' ? 'Pelanggan' : 'Produk'} dinonaktifkan ✅`, resourceId: id } : { ok: false, reply: 'Data tidak ditemukan.' };
  }
  if (action.kind === 'delete_debt_payment') {
    const payment = await prisma.debtPayment.findFirst({ where: { id: action.paymentId, debtId: action.debtId, companyId: actor.companyId } });
    const debt = await prisma.debt.findFirst({ where: { id: action.debtId, companyId: actor.companyId } });
    if (!payment || !debt) return { ok: false, reply: 'Pembayaran tidak ditemukan.' };
    await prisma.$transaction(async (db) => {
      if (payment.transactionId) { await removeLedgerForTransaction(db, payment.transactionId); await db.transaction.deleteMany({ where: { id: payment.transactionId, companyId: actor.companyId } }); }
      await db.debtPayment.delete({ where: { id: payment.id } });
      await resyncInstallmentsFromPayments(db, debt.id);
      const sum = await db.debtPayment.aggregate({ where: { debtId: debt.id }, _sum: { amount: true } });
      await db.debt.update({ where: { id: debt.id }, data: { status: computeDebtStatus(debtPayableAmount(debt), sum._sum.amount || 0, debt.status) } });
    });
    return { ok: true, reply: 'Pembayaran utang/piutang dihapus ✅', resourceId: payment.id };
  }
  if (action.kind === 'delete_invoice_payment') {
    const result = await prisma.$transaction(async (db) => {
      const invoice = await db.invoice.findFirst({ where: { id: action.invoiceId, companyId: actor.companyId } });
      if (!invoice || invoice.version !== action.version) throw new Error('Invoice berubah atau tidak ditemukan');
      const allocation = await db.invoicePaymentAllocation.findFirst({ where: { invoiceId: action.invoiceId, paymentId: action.paymentId, companyId: actor.companyId }, include: { payment: true } });
      if (!allocation) throw new Error('Pembayaran tidak ditemukan');
      const paidAmount = money(invoice.paidAmount.minus(allocation.amount));
      const status = deriveInvoiceStatus({ currentStatus: invoice.status as never, totalAmount: invoice.totalAmount, paidAmount, dueDate: invoice.dueDate });
      const updated = await db.invoice.updateMany({ where: { id: invoice.id, companyId: actor.companyId, version: action.version }, data: { paidAmount, balanceDue: money(invoice.totalAmount.minus(paidAmount)), status, paidAt: null, version: { increment: 1 } } });
      if (updated.count !== 1) throw new Error('Invoice berubah');
      if (allocation.payment.transactionId) await removeLedgerForTransaction(db, allocation.payment.transactionId);
      await db.invoicePayment.delete({ where: { id: allocation.payment.id } });
      if (allocation.payment.transactionId) await db.transaction.deleteMany({ where: { id: allocation.payment.transactionId, companyId: actor.companyId } });
      return allocation.payment.id;
    });
    return { ok: true, reply: 'Pembayaran invoice dihapus ✅', resourceId: result };
  }
  return { ok: false, reply: 'Aksi ini hanya tersedia di web atau belum didukung dengan aman.' };
}

export function operationResource(action: FinanceAction) {
  if (action.kind.includes('contact')) return 'contact';
  if (action.kind.includes('debt')) return 'debt';
  if (action.kind.includes('customer')) return 'customer';
  if (action.kind.includes('product')) return 'product';
  if (action.kind.includes('invoice')) return 'invoice';
  return 'operation';
}
