import { prisma } from '@/lib/prisma';
import { startOfMonth, endOfMonth, format } from 'date-fns';
import { createTransaction } from '@/lib/transactions/create';
import { parseFinanceMessage, type AiParseResult } from './ai-parse';
import { matchCategory } from './categories';
import { sendWhatsAppText } from './client';
import { clearSession, getOrCreateSession, parseSessionDraft, setSessionDraft } from './session';
import { formatRp, normalizePhoneE164, type TransactionDraft } from './types';

const HELP_TEXT = `Halo! Saya asisten AturCuan.

Contoh catat transaksi:
• "beli bensin 75rb"
• "jual kopi 50 ribu"
• "pemasukan transfer 1jt"

Lainnya:
• ringkas — ringkasan bulan ini
• batal — batalkan draft
• bantuan — pesan ini

Setiap transaksi akan diminta konfirmasi dulu.`;

async function findActiveLink(phoneE164: string) {
  return prisma.whatsAppLink.findFirst({
    where: { phoneE164, status: 'ACTIVE' },
    include: { company: true, user: true },
  });
}

async function tryPairing(phoneE164: string, text: string): Promise<string | null> {
  const trimmed = text.trim();

  // User said "hubungkan" without the 6-digit code
  if (/^(hubungkan|pair|kode|link)\s*$/i.test(trimmed)) {
    return 'Kirim bersama kode 6 digit dari Pengaturan → WhatsApp.\n\nContoh:\nhubungkan 123456';
  }

  const codeMatch =
    trimmed.match(/(?:hubungkan|pair|kode|link)\s*[:=]?\s*(\d{6})\b/i) ||
    trimmed.match(/^(\d{6})$/);
  if (!codeMatch) return null;

  const code = codeMatch[1];
  const pending = await prisma.whatsAppLink.findFirst({
    where: {
      pairingCode: code,
      status: 'PENDING',
      pairingExpiresAt: { gt: new Date() },
    },
    include: { company: true },
  });

  if (!pending) {
    return 'Kode pairing tidak valid atau sudah kadaluarsa. Buat kode baru di Pengaturan → WhatsApp.';
  }

  // Release this phone if linked elsewhere
  await prisma.whatsAppLink.updateMany({
    where: { phoneE164, id: { not: pending.id } },
    data: { status: 'REVOKED', pairingCode: null, pairingExpiresAt: null },
  });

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

  return `Berhasil terhubung ke workspace "${pending.company.name}".\n\nSekarang kirim transaksi, contoh: "beli kopi 15rb".`;
}

async function buildDraftFromParse(
  companyId: string,
  parsed: AiParseResult
): Promise<{ draft?: TransactionDraft; reply: string }> {
  if (!parsed.type || !parsed.amount || parsed.amount <= 0) {
    return {
      reply:
        parsed.clarifyQuestion ||
        'Belum lengkap. Sebutkan jenis (masuk/keluar) dan jumlah, contoh: "beli bensin 75rb".',
    };
  }

  const [categories, account] = await Promise.all([
    prisma.category.findMany({ where: { companyId }, orderBy: { sortOrder: 'asc' } }),
    prisma.account.findFirst({ where: { companyId }, orderBy: { sortOrder: 'asc' } }),
  ]);

  if (!account) {
    return { reply: 'Belum ada rekening di workspace. Tambah rekening dulu di AturCuan.' };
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
  userId: string,
  companyId: string,
  draft: TransactionDraft
): Promise<string> {
  const result = await createTransaction({
    companyId,
    userId,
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
    return `Gagal menyimpan: ${result.error}`;
  }

  const typeLabel = draft.type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran';
  return `Tersimpan ✅
${typeLabel} ${formatRp(draft.amount)} — ${draft.description}
Kategori: ${draft.categoryName}

Lihat di dashboard AturCuan.`;
}

export async function handleIncomingWhatsAppMessage(from: string, text: string): Promise<void> {
  const phoneE164 = normalizePhoneE164(from);
  if (!phoneE164 || !text.trim()) return;

  // Pairing can happen before link is active
  const pairReply = await tryPairing(phoneE164, text.trim());
  if (pairReply) {
    await sendWhatsAppText(phoneE164, pairReply);
    return;
  }

  const link = await findActiveLink(phoneE164);
  if (!link) {
    await sendWhatsAppText(
      phoneE164,
      'Nomor ini belum terhubung ke AturCuan.\n\nBuka Pengaturan → WhatsApp, buat kode pairing, lalu kirim: hubungkan 123456'
    );
    return;
  }

  const session = await getOrCreateSession(phoneE164);
  const draftPayload = parseSessionDraft(session.draftJson);

  // Confirm / cancel while awaiting
  if (session.state === 'AWAITING_CONFIRM' && draftPayload?.kind === 'confirm_transaction') {
    const parsed = await parseFinanceMessage(text);
    if (parsed.intent === 'confirm' || /^(ya+|iya+|ok+|oke|betul|setuju|y)$/i.test(text.trim())) {
      const reply = await confirmDraft(phoneE164, link.userId, link.companyId, draftPayload.draft);
      await sendWhatsAppText(phoneE164, reply);
      return;
    }
    if (parsed.intent === 'cancel' || /^(batal|cancel|tidak|ga|gak)$/i.test(text.trim())) {
      await clearSession(phoneE164);
      await sendWhatsAppText(phoneE164, 'Draft dibatalkan. Kirim transaksi baru kapan saja.');
      return;
    }
  }

  if (session.state === 'AWAITING_CLARIFY' && draftPayload?.kind === 'clarify') {
    const combined = `${draftPayload.pendingText} ${text}`.trim();
    await clearSession(phoneE164);
    await processFreshMessage(phoneE164, link.companyId, link.id, combined);
    return;
  }

  await processFreshMessage(phoneE164, link.companyId, link.id, text);
}

async function processFreshMessage(
  phoneE164: string,
  companyId: string,
  linkId: string,
  text: string
) {
  const parsed = await parseFinanceMessage(text);

  if (parsed.intent === 'help') {
    await sendWhatsAppText(phoneE164, HELP_TEXT);
    return;
  }

  if (parsed.intent === 'cancel') {
    await clearSession(phoneE164);
    await sendWhatsAppText(phoneE164, 'Tidak ada draft aktif.');
    return;
  }

  if (parsed.intent === 'summary') {
    const summary = await monthlySummary(companyId);
    await sendWhatsAppText(phoneE164, summary);
    return;
  }

  if (parsed.intent === 'confirm') {
    await sendWhatsAppText(phoneE164, 'Tidak ada draft menunggu konfirmasi. Kirim transaksi dulu.');
    return;
  }

  if (parsed.intent === 'create_transaction') {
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
    await sendWhatsAppText(phoneE164, reply);
    return;
  }

  await sendWhatsAppText(
    phoneE164,
    parsed.clarifyQuestion ||
      'Belum didukung. Catat pemasukan/pengeluaran, atau ketik *bantuan*.'
  );
}
