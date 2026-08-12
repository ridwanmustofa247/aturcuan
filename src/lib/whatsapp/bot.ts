import { prisma } from '@/lib/prisma';
import { computeAllocationInsights } from '@/lib/allocation-insights';
import { startOfMonth, endOfMonth, format } from 'date-fns';
import { createTransaction } from '@/lib/transactions/create';
import {
  invalidateCompanyDependencies,
  type CacheDependency,
} from '@/lib/cache/company-view-cache';
import { checkRateLimitAsync, RATE_LIMITS } from '@/lib/rate-limit';
import { issueTwoFactorCode, verifyTwoFactorCode } from '@/lib/two-factor';
import { requireCategoryWritable } from '@/lib/subscription/resource-lock';
import { parseFinanceMessage, type AiParseResult } from './ai-parse';
import { requireWhatsAppActor, type WhatsAppActor } from './auth';
import { matchCategory } from './categories';
import { sendWhatsAppText } from './client';
import {
  executeCoreAction,
  formatTransferRecommendations,
  handleReadCommand,
  isDeleteAction,
  prepareCoreAction,
} from './handlers/core';
import { matchAccountByName } from './handlers/helpers';
import {
  executeOperationalAction,
  handleOperationalRead,
  isOperationalWriteIntent,
  isSensitiveOperationalAction,
  operationalFeature,
  operationResource,
  prepareOperationalAction,
} from './handlers/operations';
import {
  executePayrollAction,
  handlePayrollReportRead,
  isPayrollAction,
  isPayrollWriteIntent,
  isSensitivePayrollAction,
  payrollFeature,
  payrollResource,
  preparePayrollAction,
} from './handlers/payroll-reports';
import { logWhatsAppAction } from './security';
import { clearSession, getOrCreateSession, parseSessionDraft, setSessionDraft } from './session';
import {
  formatRp,
  normalizePhoneE164,
  type FinanceAction,
  type TransactionDraft,
} from './types';

const HELP_TEXT = `Halo! Saya asisten AturCuan.

Yang bisa saya bantu:
• Catat pengeluaran: "beli bensin 75rb dari Kas"
• Catat pemasukan: "jual kopi 50rb ke BCA"
• Cek saldo: "saldo"
• Transfer: "transfer 500rb dari BCA ke Kas"
• Jalankan saran: "jalankan saran 1"
• Ringkasan bulan ini: "ringkas"

Setelah transaksi tersimpan, saran transfer ditampilkan otomatis jika ada.
Setiap pencatatan dan transfer akan diminta konfirmasi terlebih dahulu.
Ketik *BATAL* untuk membatalkan draft.`;

const SUPPORTED_INTENTS = new Set<AiParseResult['intent']>([
  'create_transaction',
  'account_balances',
  'create_transfer',
  'transfer_recommendations',
  'execute_recommendation',
  'execute_all_recommendations',
  'summary',
  'help',
  'confirm',
  'cancel',
]);

const LIMITED_SCOPE_TEXT = `Fitur WhatsApp saat ini hanya mendukung:
• Catat pemasukan/pengeluaran
• Cek saldo
• Transfer dan saran transfer
• Ringkasan

Ketik *BANTUAN* untuk melihat contoh perintah.`;

function featureForIntent(intent: AiParseResult['intent']) {
  return operationalFeature(intent) || payrollFeature(intent);
}

async function tryPairing(phoneE164: string, text: string): Promise<string | null> {
  const trimmed = text.trim();
  const match = trimmed.match(/^(?:daftar|hubungkan|pair|link|kode)\s*[:\-]?\s*(\d{8})$/i);
  if (!match) {
    if (/^(daftar|hubungkan|pair|link|kode)\b/i.test(trimmed)) {
      return 'Format pairing: *DAFTAR 12345678*\n\nKode didapat di AturCuan → Pengaturan → WhatsApp (QR / tautan).';
    }
    return null;
  }

  const pairingCode = match[1];
  const pending = await prisma.whatsAppLink.findFirst({
    where: {
      pairingCode,
      status: 'PENDING',
      pairingExpiresAt: { gt: new Date() },
    },
  });

  if (!pending) {
    const pairLimit = await checkRateLimitAsync(`whatsapp-pair:${phoneE164}`, RATE_LIMITS.otpVerify);
    if (!pairLimit.ok) {
      return `Terlalu banyak percobaan pairing. Coba lagi dalam ${pairLimit.retryAfterSec} detik.`;
    }
    return 'Kode tidak valid atau sudah kedaluwarsa. Buat kode baru di AturCuan → Pengaturan → WhatsApp.';
  }

  const conflict = await prisma.whatsAppLink.findFirst({
    where: {
      phoneE164,
      status: 'ACTIVE',
      id: { not: pending.id },
    },
  });
  if (conflict) {
    return 'Nomor ini sudah terhubung ke akun/workspace lain. Putuskan dulu di Pengaturan → WhatsApp.';
  }

  const existingSamePhone = await prisma.whatsAppLink.findUnique({
    where: { phoneE164 },
  });
  if (existingSamePhone && existingSamePhone.id !== pending.id) {
    await prisma.whatsAppLink.delete({ where: { id: existingSamePhone.id } });
  }

  await prisma.whatsAppLink.update({
    where: { id: pending.id },
    data: {
      phoneE164,
      status: 'ACTIVE',
      verifiedAt: new Date(),
      pairingCode: null,
      pairingExpiresAt: null,
    },
  });

  return 'Nomor WhatsApp Anda berhasil terhubung ke AturCuan.\n\nContoh: "beli kopi 15rb" atau ketik *bantuan*.';
}

async function buildDraftFromParse(
  companyId: string,
  parsed: AiParseResult
): Promise<{ draft?: TransactionDraft; reply: string }> {
  if (!parsed.type || !parsed.amount || parsed.amount <= 0) {
    return {
      reply:
        parsed.clarifyQuestion ||
        'Belum lengkap. Sebutkan jenis (masuk/keluar) dan jumlah, contoh: "beli bensin 75rb dari Kas".',
    };
  }

  const [categories, accounts] = await Promise.all([
    prisma.category.findMany({ where: { companyId }, orderBy: { sortOrder: 'asc' } }),
    prisma.account.findMany({
      where: { companyId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ]);

  if (!accounts.length) {
    return { reply: 'Belum ada rekening di workspace. Tambah rekening dulu di AturCuan.' };
  }

  let account = accounts[0];
  if (parsed.account?.trim()) {
    const resolved = matchAccountByName(accounts, parsed.account.trim());
    if ('match' in resolved) {
      account = resolved.match;
    } else if ('ambiguous' in resolved) {
      return {
        reply: `Rekening "${parsed.account.trim()}" ambigu. Sebutkan lebih spesifik:\n${resolved.ambiguous
          .map((row) => `• ${row.name}`)
          .join('\n')}`,
      };
    } else {
      return {
        reply: `Rekening "${parsed.account.trim()}" tidak ditemukan. Rekening tersedia:\n${accounts
          .map((row) => `• ${row.name}`)
          .join('\n')}\n\nContoh: "jual kopi 50rb ke ${accounts[0].name}"`,
      };
    }
  }

  const category = matchCategory(categories, parsed.type, parsed.categoryHint || parsed.description);
  if (!category) {
    return {
      reply: `Belum ada kategori ${parsed.type === 'INCOME' ? 'pemasukan' : 'pengeluaran'}. Tambah di Pengaturan.`,
    };
  }

  const date =
    parsed.date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
      ? parsed.date
      : format(new Date(), 'yyyy-MM-dd');

  const draft: TransactionDraft = {
    type: parsed.type,
    amount: Math.round(parsed.amount),
    description: (parsed.description || (parsed.type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran')).slice(
      0,
      200
    ),
    categoryId: category.id,
    categoryName: category.name,
    accountId: account.id,
    accountName: account.name,
    date,
    confidence: parsed.confidence,
  };

  const typeLabel = draft.type === 'INCOME' ? 'pemasukan' : 'pengeluaran';
  const lowConf = draft.confidence < 0.55;
  const reply = `Draft ${typeLabel}:
• ${formatRp(draft.amount)}
• ${draft.description}
• Kategori: ${draft.categoryName}
• Rekening: ${draft.accountName}
• Tanggal: ${draft.date}
${lowConf ? '\n(Saya kurang yakin — periksa dulu.)\n' : ''}
Balas *YA* untuk simpan, atau *BATAL* untuk batalkan.`;

  return { draft, reply };
}

async function monthlySummary(companyId: string): Promise<string> {
  const now = new Date();
  const txs = await prisma.transaction.findMany({
    where: {
      companyId,
      date: { gte: startOfMonth(now), lte: endOfMonth(now) },
    },
  });
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.type === 'INCOME') income += t.amount;
    else if (t.type === 'EXPENSE') expense += t.amount;
  }
  return `Ringkasan ${format(now, 'MMMM yyyy')}:
• Pemasukan: ${formatRp(income)}
• Pengeluaran: ${formatRp(expense)}
• Selisih: ${formatRp(income - expense)}
• ${txs.length} transaksi`;
}

async function confirmDraft(
  phoneE164: string,
  actor: WhatsAppActor,
  draft: TransactionDraft,
  messageId?: string
): Promise<string> {
  const categoryLock = await requireCategoryWritable(actor.companyId, draft.categoryId);
  if (categoryLock) {
    await clearSession(phoneE164);
    await auditAction(
      actor,
      messageId,
      'create_transaction',
      'transaction',
      null,
      'CREATE',
      draft,
      'FAILED',
      categoryLock.message
    );
    return `Gagal menyimpan: ${categoryLock.message}`;
  }
  const result = await createTransaction({
    companyId: actor.companyId,
    userId: actor.userId,
    date: draft.date,
    amount: draft.amount,
    description: draft.description,
    type: draft.type,
    categoryId: draft.categoryId,
    accountId: draft.accountId,
    requireExpensePocket: false,
  });

  await clearSession(phoneE164);

  if (!result.ok) {
    await auditAction(actor, messageId, 'create_transaction', 'transaction', null, 'CREATE', draft, 'FAILED', result.error);
    return `Gagal menyimpan: ${result.error}`;
  }

  await auditAction(actor, messageId, 'create_transaction', 'transaction', result.transaction.id, 'CREATE', draft, 'SUCCESS');
  const typeLabel = draft.type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran';
  let reply = `Tersimpan ✅
${typeLabel} ${formatRp(draft.amount)} — ${draft.description}
Kategori: ${draft.categoryName}
Rekening: ${draft.accountName}`;

  try {
    const insights = await computeAllocationInsights(actor.companyId);
    if (insights.recommendations.length) {
      reply += `\n\n${formatTransferRecommendations(insights)}`;
    }
  } catch (err) {
    console.warn('[whatsapp] transfer recommendations after save failed', err);
  }

  return reply;
}

async function auditAction(
  actor: WhatsAppActor,
  messageId: string | undefined | null,
  intent: string,
  resourceType: string,
  resourceId: string | null,
  action: string,
  payload: unknown,
  result: 'PENDING' | 'SUCCESS' | 'DENIED' | 'FAILED',
  detail?: string
) {
  await logWhatsAppAction({
    companyId: actor.companyId,
    userId: actor.userId,
    phoneE164: actor.phoneE164,
    messageId,
    intent,
    resourceType,
    resourceId,
    action,
    payload,
    result,
    detail,
  });
}

export async function handleIncomingWhatsAppMessage(
  from: string,
  text: string,
  messageId?: string
): Promise<void> {
  const phoneE164 = normalizePhoneE164(from);
  if (!phoneE164 || !text.trim()) return;

  // Pairing can happen before link is active
  const pairReply = await tryPairing(phoneE164, text.trim());
  if (pairReply) {
    await sendWhatsAppText(phoneE164, pairReply);
    return;
  }

  const actorResult = await requireWhatsAppActor(phoneE164);
  if (!actorResult.ok) {
    await sendWhatsAppText(phoneE164, actorResult.reply);
    return;
  }
  const actor = actorResult.actor;

  const session = await getOrCreateSession(phoneE164);
  const draftPayload = parseSessionDraft(session.draftJson);

  if (session.state === 'AWAITING_OTP' && draftPayload?.kind === 'otp_delete') {
    if (/^(batal|cancel)$/i.test(text.trim())) {
      await clearSession(phoneE164);
      await sendWhatsAppText(phoneE164, 'Penghapusan dibatalkan.');
      return;
    }
    if (!/^\d{6}$/.test(text.trim())) {
      await sendWhatsAppText(phoneE164, 'Masukkan kode OTP 6 digit dari email, atau *BATAL*.');
      return;
    }
    const limit = await checkRateLimitAsync(`whatsapp:${actor.userId}`, RATE_LIMITS.otpVerify);
    if (!limit.ok) {
      await sendWhatsAppText(phoneE164, `Terlalu banyak percobaan. Coba lagi dalam ${limit.retryAfterSec} detik.`);
      return;
    }
    try {
      await verifyTwoFactorCode(actor.userId, text.trim());
    } catch (error) {
      await sendWhatsAppText(phoneE164, error instanceof Error ? error.message : 'OTP tidak valid.');
      return;
    }
    const writable = await requireWhatsAppActor(phoneE164, {
      write: true,
      feature: featureForIntent(draftPayload.action.kind as AiParseResult['intent']) || undefined,
    });
    if (!writable.ok) {
      await clearSession(phoneE164);
      await sendWhatsAppText(phoneE164, writable.reply);
      return;
    }
    const result = await executeAndAudit(
      writable.actor,
      draftPayload.action,
      messageId || draftPayload.messageId
    );
    await clearSession(phoneE164);
    await sendWhatsAppText(phoneE164, result);
    return;
  }

  // Confirm / cancel while awaiting
  if (session.state === 'AWAITING_CONFIRM' && draftPayload?.kind === 'confirm_transaction') {
    const parsed = await parseFinanceMessage(text);
    if (parsed.intent === 'confirm' || /^(ya+|iya+|ok+|oke|betul|setuju|y)$/i.test(text.trim())) {
      const writable = await requireWhatsAppActor(phoneE164, { write: true });
      if (!writable.ok) {
        await clearSession(phoneE164);
        await sendWhatsAppText(phoneE164, writable.reply);
        return;
      }
      const reply = await confirmDraft(phoneE164, writable.actor, draftPayload.draft, messageId);
      await sendWhatsAppText(phoneE164, reply);
      return;
    }
    if (parsed.intent === 'cancel' || /^(batal|cancel|tidak|ga|gak)$/i.test(text.trim())) {
      await clearSession(phoneE164);
      await sendWhatsAppText(phoneE164, 'Draft dibatalkan. Kirim transaksi baru kapan saja.');
      return;
    }
  }

  if (session.state === 'AWAITING_CONFIRM' && draftPayload?.kind === 'confirm_action') {
    const parsed = await parseFinanceMessage(text);
    if (parsed.intent === 'cancel') {
      await clearSession(phoneE164);
      await sendWhatsAppText(phoneE164, 'Aksi dibatalkan.');
      return;
    }
    if (parsed.intent === 'confirm') {
      const writable = await requireWhatsAppActor(phoneE164, {
        write: true,
        feature: featureForIntent(draftPayload.action.kind as AiParseResult['intent']) || undefined,
      });
      if (!writable.ok) {
        await clearSession(phoneE164);
        await sendWhatsAppText(phoneE164, writable.reply);
        return;
      }
      if (
        isDeleteAction(draftPayload.action) ||
        isSensitiveOperationalAction(draftPayload.action) ||
        isSensitivePayrollAction(draftPayload.action)
      ) {
        const limit = await checkRateLimitAsync(`whatsapp:${actor.userId}`, RATE_LIMITS.otpSend);
        if (!limit.ok) {
          await sendWhatsAppText(phoneE164, `Batas kirim OTP tercapai. Coba lagi dalam ${limit.retryAfterSec} detik.`);
          return;
        }
        const issued = await issueTwoFactorCode(actor.userId, 'sensitive');
        await setSessionDraft(
          phoneE164,
          'AWAITING_OTP',
          { kind: 'otp_delete', action: draftPayload.action, messageId: draftPayload.messageId },
          { linkId: actor.linkId, companyId: actor.companyId }
        );
        await sendWhatsAppText(phoneE164, `${issued.message}\n\nBalas dengan kode OTP 6 digit atau *BATAL*.`);
        return;
      }
      const reply = await executeAndAudit(
        writable.actor,
        draftPayload.action,
        messageId || draftPayload.messageId
      );
      await clearSession(phoneE164);
      await sendWhatsAppText(phoneE164, reply);
      return;
    }
  }

  if (session.state === 'AWAITING_CLARIFY' && draftPayload?.kind === 'clarify') {
    const combined = `${draftPayload.pendingText} ${text}`.trim();
    await clearSession(phoneE164);
    await processFreshMessage(actor, combined, messageId);
    return;
  }

  await processFreshMessage(actor, text, messageId);
}

async function processFreshMessage(
  actor: WhatsAppActor,
  text: string,
  messageId?: string
) {
  const { phoneE164, companyId, linkId } = actor;
  const parsed = await parseFinanceMessage(text);
  if (!SUPPORTED_INTENTS.has(parsed.intent)) {
    await sendWhatsAppText(phoneE164, LIMITED_SCOPE_TEXT);
    return;
  }
  const feature = featureForIntent(parsed.intent);
  let scopedActor = actor;
  if (feature) {
    const scoped = await requireWhatsAppActor(phoneE164, {
      feature,
      write: isOperationalWriteIntent(parsed.intent) || isPayrollWriteIntent(parsed.intent),
    });
    if (!scoped.ok) {
      await auditAction(actor, messageId, parsed.intent, feature, null, 'ACCESS', parsed, 'DENIED', scoped.reply);
      await sendWhatsAppText(phoneE164, scoped.reply);
      return;
    }
    scopedActor = scoped.actor;
  }

  if (parsed.intent === 'help') {
    await sendWhatsAppText(phoneE164, HELP_TEXT);
    return;
  }

  if (parsed.intent === 'cancel') {
    await clearSession(phoneE164);
    await sendWhatsAppText(phoneE164, 'Tidak ada draft aktif.');
    return;
  }

  if (parsed.intent === 'web_only') {
    await sendWhatsAppText(
      phoneE164,
      parsed.clarifyQuestion ||
        'Pengaturan perusahaan, anggota, keamanan, dan langganan hanya tersedia di web AturCuan.'
    );
    return;
  }

  if (parsed.intent === 'summary') {
    const summary = await monthlySummary(companyId);
    await sendWhatsAppText(phoneE164, summary);
    return;
  }

  const readReply = await handleReadCommand(actor, parsed);
  if (readReply) {
    await sendWhatsAppText(phoneE164, readReply);
    return;
  }
  const operationalReadReply = await handleOperationalRead(scopedActor, parsed);
  if (operationalReadReply) {
    await sendWhatsAppText(phoneE164, operationalReadReply);
    return;
  }
  const payrollReportReply = await handlePayrollReportRead(scopedActor, parsed);
  if (payrollReportReply) {
    await sendWhatsAppText(phoneE164, payrollReportReply);
    return;
  }

  if (parsed.intent === 'confirm') {
    await sendWhatsAppText(phoneE164, 'Tidak ada draft menunggu konfirmasi. Kirim transaksi dulu.');
    return;
  }

  if (parsed.intent === 'create_transaction') {
    const writable = await requireWhatsAppActor(phoneE164, { write: true });
    if (!writable.ok) {
      await auditAction(actor, messageId, parsed.intent, 'transaction', null, 'CREATE', parsed, 'DENIED', writable.reply);
      await sendWhatsAppText(phoneE164, writable.reply);
      return;
    }
    const needsClarify =
      !parsed.type ||
      !parsed.amount ||
      parsed.amount <= 0 ||
      (parsed.clarifyQuestion && parsed.confidence < 0.5);

    if (needsClarify && (!parsed.type || !parsed.amount)) {
      await setSessionDraft(
        phoneE164,
        'AWAITING_CLARIFY',
        {
          kind: 'clarify',
          pendingText: text,
          question: parsed.clarifyQuestion || 'Tolong lengkapi jenis dan jumlah.',
        },
        { linkId, companyId }
      );
      await sendWhatsAppText(
        phoneE164,
        parsed.clarifyQuestion || 'Lengkapi: ini pemasukan atau pengeluaran, dan berapa jumlahnya?'
      );
      return;
    }

    const { draft, reply } = await buildDraftFromParse(companyId, parsed);
    if (!draft) {
      await sendWhatsAppText(phoneE164, reply);
      return;
    }

    await setSessionDraft(
      phoneE164,
      'AWAITING_CONFIRM',
      { kind: 'confirm_transaction', draft },
      { linkId, companyId }
    );
    await auditAction(actor, messageId, parsed.intent, 'transaction', null, 'CREATE', draft, 'PENDING');
    await sendWhatsAppText(phoneE164, reply);
    return;
  }

  if (
    [
      'create_transfer',
      'update_transaction',
      'delete_transaction',
      'delete_transfer',
      'create_account',
      'update_account',
      'delete_account',
      'create_category',
      'update_category',
      'delete_category',
      'create_pocket',
      'update_pocket',
      'delete_pocket',
      'execute_recommendation',
      'execute_all_recommendations',
    ].includes(parsed.intent)
  ) {
    const writable = await requireWhatsAppActor(phoneE164, { write: true });
    if (!writable.ok) {
      await auditAction(
        actor,
        messageId,
        parsed.intent,
        parsed.intent.includes('transaction') ? 'transaction' : 'account_transfer',
        null,
        parsed.intent.startsWith('delete') ? 'DELETE' : parsed.intent.startsWith('update') ? 'UPDATE' : 'CREATE',
        parsed,
        'DENIED',
        writable.reply
      );
      await sendWhatsAppText(phoneE164, writable.reply);
      return;
    }
    const prepared = await prepareCoreAction(writable.actor, parsed);
    if (!prepared.action) {
      await sendWhatsAppText(phoneE164, prepared.reply);
      return;
    }
    await setSessionDraft(
      phoneE164,
      'AWAITING_CONFIRM',
      { kind: 'confirm_action', action: prepared.action, messageId },
      { linkId, companyId }
    );
    await auditAction(
      actor,
      messageId,
      parsed.intent,
      resourceTypeFor(prepared.action),
      resourceIdFor(prepared.action),
      actionNameFor(prepared.action),
      prepared.action,
      'PENDING'
    );
    await sendWhatsAppText(phoneE164, prepared.reply);
    return;
  }

  if (feature && isOperationalWriteIntent(parsed.intent)) {
    const prepared = await prepareOperationalAction(scopedActor, parsed, messageId);
    if (!prepared.action) {
      await sendWhatsAppText(phoneE164, prepared.reply);
      return;
    }
    await setSessionDraft(
      phoneE164,
      'AWAITING_CONFIRM',
      { kind: 'confirm_action', action: prepared.action, messageId },
      { linkId, companyId }
    );
    await auditAction(
      scopedActor,
      messageId,
      parsed.intent,
      operationResource(prepared.action),
      resourceIdFor(prepared.action),
      actionNameFor(prepared.action),
      prepared.action,
      'PENDING'
    );
    await sendWhatsAppText(phoneE164, prepared.reply);
    return;
  }

  if (feature && isPayrollWriteIntent(parsed.intent)) {
    const prepared = await preparePayrollAction(scopedActor, parsed);
    if (!prepared.action) {
      await sendWhatsAppText(phoneE164, prepared.reply);
      return;
    }
    await setSessionDraft(
      phoneE164,
      'AWAITING_CONFIRM',
      { kind: 'confirm_action', action: prepared.action, messageId },
      { linkId, companyId }
    );
    await auditAction(
      scopedActor,
      messageId,
      parsed.intent,
      payrollResource(prepared.action),
      resourceIdFor(prepared.action),
      actionNameFor(prepared.action),
      prepared.action,
      'PENDING'
    );
    await sendWhatsAppText(phoneE164, prepared.reply);
    return;
  }

  await sendWhatsAppText(
    phoneE164,
    parsed.clarifyQuestion ||
      'Belum didukung. Catat pemasukan/pengeluaran, atau ketik *bantuan*.'
  );
}

function resourceTypeFor(action: FinanceAction) {
  if (isPayrollAction(action)) return payrollResource(action);
  if (operationalFeature(action.kind as AiParseResult['intent'])) return operationResource(action);
  if (action.kind.includes('account') && !action.kind.includes('transaction')) return 'account';
  if (action.kind.includes('category')) return 'category';
  if (action.kind.includes('pocket')) return 'allocation_category';
  return action.kind.includes('transaction') ? 'transaction' : 'account_transfer';
}

function resourceIdFor(action: FinanceAction): string | null {
  if (action.kind === 'update_transaction' || action.kind === 'delete_transaction') {
    return action.transactionId;
  }
  if (action.kind === 'delete_transfer') return action.transferId;
  if ('accountId' in action && action.kind.includes('account')) return action.accountId ?? null;
  if ('categoryId' in action && action.kind.includes('category')) return action.categoryId ?? null;
  if ('pocketId' in action) return action.pocketId ?? null;
  if ('invoiceId' in action) return action.invoiceId ?? null;
  if ('debtId' in action) return action.debtId ?? null;
  if (action.kind === 'update_contact' || action.kind === 'delete_contact') return action.contactId;
  if (action.kind === 'update_customer' || action.kind === 'delete_customer') return action.customerId;
  if ('productId' in action) return action.productId ?? null;
  if ('employeeId' in action) return action.employeeId ?? null;
  if ('payrollRunId' in action) return action.payrollRunId ?? null;
  return null;
}

function actionNameFor(action: FinanceAction) {
  if (action.kind === 'clear_attendance') return 'DELETE';
  if (action.kind === 'upsert_attendance') return 'UPDATE';
  if (action.kind.startsWith('delete_')) return 'DELETE';
  if (action.kind.startsWith('update_')) return 'UPDATE';
  if (action.kind.startsWith('cancel_')) return 'CANCEL';
  if (action.kind.startsWith('issue_')) return 'ISSUE';
  if (action.kind.startsWith('send_')) return 'SEND';
  if (action.kind.startsWith('record_')) return 'PAYMENT';
  if (action.kind.startsWith('pay_')) return 'PAYMENT';
  return 'CREATE';
}

function cacheDependenciesFor(action: FinanceAction): CacheDependency[] {
  const dependencies: CacheDependency[] = ['company-data'];
  if (action.kind.includes('invoice')) dependencies.push('invoice-data');
  if (action.kind.includes('payroll')) dependencies.push('payroll-data');
  if (action.kind.includes('product')) dependencies.push('inventory-data');
  if (action.kind === 'issue_invoice' || action.kind === 'cancel_invoice') {
    dependencies.push('inventory-data');
  }
  return dependencies;
}

async function executeAndAudit(
  actor: WhatsAppActor,
  action: FinanceAction,
  messageId?: string | null
) {
  try {
    const result = isPayrollAction(action)
      ? await executePayrollAction(actor, action)
      : operationalFeature(action.kind as AiParseResult['intent'])
        ? await executeOperationalAction(actor, action)
        : await executeCoreAction(actor, action);
    if (result.ok) {
      await invalidateCompanyDependencies(
        actor.companyId,
        cacheDependenciesFor(action)
      );
    }
    await auditAction(
      actor,
      messageId,
      action.kind,
      resourceTypeFor(action),
      result.resourceId || resourceIdFor(action),
      actionNameFor(action),
      action,
      result.ok ? 'SUCCESS' : 'FAILED',
      result.ok ? undefined : result.reply
    );
    return result.reply;
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown error';
    await auditAction(
      actor,
      messageId,
      action.kind,
      resourceTypeFor(action),
      resourceIdFor(action),
      actionNameFor(action),
      action,
      'FAILED',
      detail
    );
    return 'Aksi gagal karena kesalahan internal.';
  }
}
