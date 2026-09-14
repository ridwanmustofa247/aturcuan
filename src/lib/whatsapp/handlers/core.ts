import { format } from 'date-fns';
import { computeAccountBalances } from '@/lib/accounts';
import { computeAllocationInsights } from '@/lib/allocation-insights';
import {
  removeLedgerForTransaction,
  syncLedgerForTransaction,
} from '@/lib/allocation-pockets';
import { prisma } from '@/lib/prisma';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';
import {
  requireAccountLimit,
  requireAllocationCategoryLimit,
  requireCategoryLimit,
} from '@/lib/subscription/enforce';
import {
  requireAccountWritable,
  requireAllocationWritable,
  requireCategoryWritable,
} from '@/lib/subscription/resource-lock';
import { createAccountTransfer, deleteAccountTransfer } from '@/lib/transfers';
import type { WhatsAppActor } from '../auth';
import type { AiParseResult } from '../ai-parse';
import { formatRp, type FinanceAction } from '../types';
import { resolveExplicitReference } from './helpers';

function shortId(id: string) {
  return id.slice(0, 8);
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

async function resolveAccount(companyId: string, hint: string) {
  const accounts = await prisma.account.findMany({
    where: { companyId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });
  const key = normalize(hint);
  const exact = accounts.find((account) => normalize(account.name) === key);
  if (exact) return exact;
  const matches = accounts.filter(
    (account) => normalize(account.name).includes(key) || key.includes(normalize(account.name))
  );
  return matches.length === 1 ? matches[0] : null;
}

export async function handleReadCommand(
  actor: WhatsAppActor,
  parsed: AiParseResult
): Promise<string | null> {
  if (parsed.intent === 'account_balances') {
    const balances = await computeAccountBalances(actor.companyId);
    if (!balances.length) return 'Belum ada rekening.';
    return `Saldo rekening:\n${balances
      .map((account) => `• [${shortId(account.id)}] ${account.name}: ${formatRp(account.balance)}`)
      .join('\n')}\n\nGunakan ID untuk detail/edit/hapus.`;
  }

  if (parsed.intent === 'detail_account') {
    const row = await resolveExplicitReference(
      await prisma.account.findMany({ where: { companyId: actor.companyId }, take: 200 }),
      parsed.reference || ''
    );
    if (!row) return 'ID rekening tidak ditemukan atau ambigu.';
    const balance = (await computeAccountBalances(actor.companyId)).find((item) => item.id === row.id)?.balance ?? 0;
    return `Rekening [${shortId(row.id)}]\n• ${row.name}\n• Tipe: ${row.type}\n• Saldo: ${formatRp(balance)}`;
  }

  if (parsed.intent === 'detail_category') {
    const row = await resolveExplicitReference(
      await prisma.category.findMany({ where: { companyId: actor.companyId }, take: 200 }),
      parsed.reference || ''
    );
    return row
      ? `Kategori [${shortId(row.id)}]\n• ${row.name}\n• Tipe: ${row.type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran'}`
      : 'ID kategori tidak ditemukan atau ambigu.';
  }

  if (parsed.intent === 'detail_pocket') {
    const row = await resolveExplicitReference(
      await prisma.allocationCategory.findMany({
        where: { companyId: actor.companyId, kind: ALLOCATION_KIND.USER },
        include: { account: true },
        take: 200,
      }),
      parsed.reference || ''
    );
    return row
      ? `Kantong [${shortId(row.id)}]\n• ${row.name}\n• Rekening: ${row.account?.name || '-'}\n• Porsi: ${row.sharePercent}%`
      : 'ID kantong tidak ditemukan atau ambigu.';
  }

  if (parsed.intent === 'recent_transactions') {
    const rows = await prisma.transaction.findMany({
      where: { companyId: actor.companyId, transferAdminFeeForId: null },
      include: { account: true, category: true },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 10,
    });
    if (!rows.length) return 'Belum ada transaksi.';
    return `10 transaksi terakhir:\n${rows
      .map(
        (row) =>
          `• [${shortId(row.id)}] ${format(row.date, 'dd/MM')} ${row.type === 'INCOME' ? '+' : '-'}${formatRp(row.amount)} — ${row.description} (${row.account?.name || '-'})`
      )
      .join('\n')}\n\nGunakan ID di dalam kurung untuk edit/hapus.`;
  }

  if (parsed.intent === 'list_transfers') {
    const rows = await prisma.accountTransfer.findMany({
      where: { companyId: actor.companyId },
      include: { fromAccount: true, toAccount: true },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 10,
    });
    if (!rows.length) return 'Belum ada transfer antar rekening.';
    return `Transfer terakhir:\n${rows
      .map(
        (row) =>
          `• [${shortId(row.id)}] ${format(row.date, 'dd/MM')} ${formatRp(row.amount)} ${row.fromAccount.name} → ${row.toAccount.name}${row.adminFee > 0 ? ` (biaya ${formatRp(row.adminFee)})` : ''}`
      )
      .join('\n')}`;
  }

  if (parsed.intent === 'list_categories') {
    const categories = await prisma.category.findMany({
      where: { companyId: actor.companyId },
      orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }],
    });
    if (!categories.length) return 'Belum ada kategori.';
    return `Kategori:\n${categories
      .map((category) => `• [${shortId(category.id)}] ${category.type === 'INCOME' ? 'Masuk' : 'Keluar'}: ${category.name}`)
      .join('\n')}\n\nGunakan ID untuk detail/edit/hapus.`;
  }

  if (parsed.intent === 'list_pockets') {
    const insights = await computeAllocationInsights(actor.companyId);
    if (!insights.pockets.length) return 'Belum ada kantong alokasi.';
    return `Kantong alokasi:\n${insights.pockets
      .map((pocket) => `• [${shortId(pocket.id)}] ${pocket.name}: ${formatRp(pocket.displayBalance)} (${pocket.percentage}%)`)
      .join('\n')}\n\nGunakan ID untuk detail/edit/hapus.`;
  }

  if (parsed.intent === 'transfer_recommendations') {
    return formatTransferRecommendations(await computeAllocationInsights(actor.companyId));
  }

  return null;
}

export function formatTransferRecommendations(
  insights: Awaited<ReturnType<typeof computeAllocationInsights>>
) {
  if (!insights.recommendations.length) {
    return 'Tidak ada saran transfer saat ini. Alokasi rekening sudah sesuai.';
  }
  return `Saran transfer (${insights.period}):\n${insights.recommendations
    .map(
      (item, index) =>
        `${index + 1}. ${formatRp(item.amount)} ${item.fromAccountName} → ${item.toAccountName}\n   ${item.reason}`
    )
    .join('\n')}\n\nKetik "jalankan saran 1" atau "jalankan semua saran".`;
}

export async function prepareCoreAction(
  actor: WhatsAppActor,
  parsed: AiParseResult
): Promise<{ action?: FinanceAction; reply: string }> {
  const confirm = (action: FinanceAction, lines: string[]) => ({
    action,
    reply: `Preview:\n${lines.map((line) => `• ${line}`).join('\n')}\n\nBalas *YA* untuk lanjut atau *BATAL*.`,
  });

  if (parsed.intent === 'create_account') {
    if (!parsed.name?.trim()) return { reply: 'Nama rekening wajib diisi.' };
    const accountType = parsed.accountType || 'BANK';
    return confirm(
      { kind: 'create_account', name: parsed.name.trim(), accountType, initialBalance: parsed.amount || 0 },
      [`Tambah rekening ${parsed.name.trim()}`, `Tipe: ${accountType}`, `Saldo awal: ${formatRp(parsed.amount || 0)}`]
    );
  }

  if (parsed.intent === 'create_category') {
    if (!parsed.name?.trim() || !parsed.type) return { reply: 'Format: tambah kategori Operasional pengeluaran' };
    return confirm(
      { kind: 'create_category', name: parsed.name.trim(), categoryType: parsed.type },
      [`Tambah kategori ${parsed.name.trim()}`, parsed.type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran']
    );
  }

  if (parsed.intent === 'create_pocket') {
    if (!parsed.name?.trim() || !parsed.account) return { reply: 'Format: tambah kantong Operasional di BCA' };
    const account = await resolveAccount(actor.companyId, parsed.account);
    if (!account) return { reply: 'Rekening tidak ditemukan atau namanya ambigu.' };
    return confirm(
      { kind: 'create_pocket', name: parsed.name.trim(), accountId: account.id, accountName: account.name },
      [`Tambah kantong ${parsed.name.trim()}`, `Rekening: ${account.name}`]
    );
  }

  if (
    ['update_account', 'delete_account', 'update_category', 'delete_category', 'update_pocket', 'delete_pocket'].includes(parsed.intent)
  ) {
    if (!parsed.reference) return { reply: 'Sebutkan ID data yang akan diubah.' };
    if (parsed.intent.includes('account')) {
      const row = resolveExplicitReference(
        await prisma.account.findMany({ where: { companyId: actor.companyId }, take: 200 }),
        parsed.reference
      );
      if (!row) return { reply: 'ID rekening tidak ditemukan atau ambigu.' };
      if (parsed.intent === 'delete_account') {
        return confirm({ kind: 'delete_account', accountId: row.id }, [`HAPUS rekening ${row.name}`, 'Dilanjutkan dengan OTP email']);
      }
      if (!parsed.name?.trim()) return { reply: 'Sebutkan nama baru rekening.' };
      return confirm({ kind: 'update_account', accountId: row.id, name: parsed.name.trim() }, [`Ubah rekening ${row.name}`, `Nama: ${parsed.name.trim()}`]);
    }
    if (parsed.intent.includes('category')) {
      const row = resolveExplicitReference(
        await prisma.category.findMany({ where: { companyId: actor.companyId }, take: 200 }),
        parsed.reference
      );
      if (!row) return { reply: 'ID kategori tidak ditemukan atau ambigu.' };
      if (parsed.intent === 'delete_category') {
        return confirm({ kind: 'delete_category', categoryId: row.id }, [`HAPUS kategori ${row.name}`, 'Dilanjutkan dengan OTP email']);
      }
      if (!parsed.name?.trim()) return { reply: 'Sebutkan nama baru kategori.' };
      return confirm({ kind: 'update_category', categoryId: row.id, name: parsed.name.trim() }, [`Ubah kategori ${row.name}`, `Nama: ${parsed.name.trim()}`]);
    }
    const row = resolveExplicitReference(
      await prisma.allocationCategory.findMany({ where: { companyId: actor.companyId, kind: ALLOCATION_KIND.USER }, take: 200 }),
      parsed.reference
    );
    if (!row) return { reply: 'ID kantong tidak ditemukan atau ambigu.' };
    if (parsed.intent === 'delete_pocket') {
      return confirm({ kind: 'delete_pocket', pocketId: row.id }, [`HAPUS kantong ${row.name}`, 'Dilanjutkan dengan OTP email']);
    }
    if (!parsed.name?.trim()) return { reply: 'Sebutkan nama baru kantong.' };
    return confirm({ kind: 'update_pocket', pocketId: row.id, name: parsed.name.trim() }, [`Ubah kantong ${row.name}`, `Nama: ${parsed.name.trim()}`]);
  }

  if (parsed.intent === 'create_transfer') {
    if (!parsed.amount || !parsed.fromAccount || !parsed.toAccount) {
      return { reply: 'Format: transfer 500rb dari BCA ke Kas' };
    }
    const [from, to] = await Promise.all([
      resolveAccount(actor.companyId, parsed.fromAccount),
      resolveAccount(actor.companyId, parsed.toAccount),
    ]);
    if (!from || !to) {
      return { reply: 'Rekening asal/tujuan tidak ditemukan atau namanya ambigu.' };
    }
    const action: FinanceAction = {
      kind: 'create_transfer',
      amount: parsed.amount,
      fromAccountId: from.id,
      fromAccountName: from.name,
      toAccountId: to.id,
      toAccountName: to.name,
      date: parsed.date || format(new Date(), 'yyyy-MM-dd'),
    };
    return {
      action,
      reply: `Preview transfer:\n• ${formatRp(action.amount)}\n• ${from.name} → ${to.name}\n• Tanggal: ${action.date}\n\nBalas *YA* untuk jalankan atau *BATAL*.`,
    };
  }

  if (parsed.intent === 'update_transaction') {
    if (!parsed.reference) return { reply: parsed.clarifyQuestion || 'Sebutkan ID transaksi.' };
    const rows = await prisma.transaction.findMany({
      where: { companyId: actor.companyId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const transaction = resolveExplicitReference(rows, parsed.reference);
    if (!transaction) return { reply: 'ID transaksi tidak ditemukan atau potongan ID ambigu.' };
    if (!parsed.amount && !parsed.description && !parsed.date) {
      return { reply: 'Sebutkan nilai baru: jumlah, deskripsi, atau tanggal.' };
    }
    if (parsed.amount !== undefined && (!Number.isFinite(parsed.amount) || parsed.amount <= 0)) {
      return { reply: 'Jumlah baru harus lebih dari 0.' };
    }
    if (parsed.date && Number.isNaN(new Date(parsed.date).getTime())) {
      return { reply: 'Tanggal baru tidak valid. Gunakan format YYYY-MM-DD.' };
    }
    const action: FinanceAction = {
      kind: 'update_transaction',
      transactionId: transaction.id,
      ...(parsed.amount ? { amount: parsed.amount } : {}),
      ...(parsed.description ? { description: parsed.description } : {}),
      ...(parsed.date ? { date: parsed.date } : {}),
    };
    return {
      action,
      reply: `Preview perubahan transaksi [${shortId(transaction.id)}]:\n• ${transaction.description} → ${action.description || transaction.description}\n• ${formatRp(transaction.amount)} → ${formatRp(action.amount || transaction.amount)}\n• ${format(transaction.date, 'yyyy-MM-dd')} → ${action.date || format(transaction.date, 'yyyy-MM-dd')}\n\nBalas *YA* atau *BATAL*.`,
    };
  }

  if (parsed.intent === 'delete_transaction' || parsed.intent === 'delete_transfer') {
    if (!parsed.reference) return { reply: parsed.clarifyQuestion || 'Sebutkan ID yang akan dihapus.' };
    if (parsed.intent === 'delete_transaction') {
      const rows = await prisma.transaction.findMany({
        where: { companyId: actor.companyId },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      const row = resolveExplicitReference(rows, parsed.reference);
      if (!row) return { reply: 'ID transaksi tidak ditemukan atau potongan ID ambigu.' };
      return {
        action: { kind: 'delete_transaction', transactionId: row.id },
        reply: `Preview HAPUS transaksi [${shortId(row.id)}]:\n• ${row.description}\n• ${formatRp(row.amount)}\n• ${format(row.date, 'yyyy-MM-dd')}\n\nBalas *YA* untuk lanjut ke OTP email atau *BATAL*.`,
      };
    }
    const rows = await prisma.accountTransfer.findMany({
      where: { companyId: actor.companyId },
      include: { fromAccount: true, toAccount: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const row = resolveExplicitReference(rows, parsed.reference);
    if (!row) return { reply: 'ID transfer tidak ditemukan atau potongan ID ambigu.' };
    return {
      action: { kind: 'delete_transfer', transferId: row.id },
      reply: `Preview HAPUS transfer [${shortId(row.id)}]:\n• ${formatRp(row.amount)} ${row.fromAccount.name} → ${row.toAccount.name}\n\nBalas *YA* untuk lanjut ke OTP email atau *BATAL*.`,
    };
  }

  if (parsed.intent === 'execute_recommendation') {
    const insights = await computeAllocationInsights(actor.companyId);
    const index = parsed.recommendationIndex || 0;
    const item = insights.recommendations[index - 1];
    if (!item) return { reply: `Saran nomor ${index} tidak tersedia.\n\n${formatTransferRecommendations(insights)}` };
    return {
      action: { kind: 'execute_recommendation', index },
      reply: `Preview saran ${index}:\n• ${formatRp(item.amount)} ${item.fromAccountName} → ${item.toAccountName}\n\nNilai akan dihitung ulang saat konfirmasi. Balas *YA* atau *BATAL*.`,
    };
  }

  if (parsed.intent === 'execute_all_recommendations') {
    const insights = await computeAllocationInsights(actor.companyId);
    if (!insights.recommendations.length) return { reply: formatTransferRecommendations(insights) };
    return {
      action: { kind: 'execute_all_recommendations' },
      reply: `Preview jalankan ${insights.recommendations.length} saran, total ${formatRp(
        insights.recommendations.reduce((sum, row) => sum + row.amount, 0)
      )}.\n\nSaran akan dihitung ulang satu per satu saat konfirmasi. Balas *YA* atau *BATAL*.`,
    };
  }

  return { reply: parsed.clarifyQuestion || 'Perintah belum didukung.' };
}

export function isDeleteAction(action: FinanceAction) {
  return [
    'delete_transaction',
    'delete_transfer',
    'delete_account',
    'delete_category',
    'delete_pocket',
  ].includes(action.kind);
}

export async function executeCoreAction(
  actor: WhatsAppActor,
  action: FinanceAction
): Promise<{ ok: boolean; reply: string; resourceId?: string }> {
  if (action.kind === 'create_account') {
    const violation = await requireAccountLimit(actor.companyId);
    if (violation) return { ok: false, reply: violation.message };
    if (!action.name.trim() || !['CASH', 'BANK', 'EWALLET'].includes(action.accountType)) {
      return { ok: false, reply: 'Nama atau tipe rekening tidak valid.' };
    }
    const count = await prisma.account.count({ where: { companyId: actor.companyId } });
    const row = await prisma.account.create({
      data: {
        companyId: actor.companyId,
        name: action.name.trim(),
        type: action.accountType,
        initialBalance: action.initialBalance,
        color: '#64748b',
        sortOrder: count,
      },
    });
    return { ok: true, reply: `Rekening ${row.name} ditambahkan ✅`, resourceId: row.id };
  }

  if (action.kind === 'update_account') {
    const row = await prisma.account.findFirst({ where: { id: action.accountId, companyId: actor.companyId } });
    if (!row) return { ok: false, reply: 'Rekening tidak ditemukan.' };
    const lock = await requireAccountWritable(actor.companyId, row.id);
    if (lock) return { ok: false, reply: lock.message };
    const updated = await prisma.account.update({
      where: { id: row.id },
      data: {
        ...(action.name?.trim() ? { name: action.name.trim() } : {}),
        ...(action.accountType && ['CASH', 'BANK', 'EWALLET'].includes(action.accountType)
          ? { type: action.accountType }
          : {}),
      },
    });
    return { ok: true, reply: `Rekening ${updated.name} diperbarui ✅`, resourceId: updated.id };
  }

  if (action.kind === 'delete_account') {
    const row = await prisma.account.findFirst({ where: { id: action.accountId, companyId: actor.companyId } });
    if (!row) return { ok: false, reply: 'Rekening tidak ditemukan.' };
    const lock = await requireAccountWritable(actor.companyId, row.id);
    if (lock) return { ok: false, reply: lock.message };
    const [transactions, transfers, pockets] = await Promise.all([
      prisma.transaction.count({ where: { accountId: row.id, companyId: actor.companyId } }),
      prisma.accountTransfer.count({
        where: { companyId: actor.companyId, OR: [{ fromAccountId: row.id }, { toAccountId: row.id }] },
      }),
      prisma.allocationCategory.count({ where: { companyId: actor.companyId, accountId: row.id, kind: ALLOCATION_KIND.USER } }),
    ]);
    if (transactions || transfers || pockets) {
      return { ok: false, reply: 'Rekening masih memiliki transaksi, transfer, atau kantong tertaut.' };
    }
    await prisma.account.delete({ where: { id: row.id } });
    return { ok: true, reply: 'Rekening dihapus ✅', resourceId: row.id };
  }

  if (action.kind === 'create_category') {
    const violation = await requireCategoryLimit(actor.companyId);
    if (violation) return { ok: false, reply: violation.message };
    const count = await prisma.category.count({ where: { companyId: actor.companyId, type: action.categoryType } });
    const row = await prisma.category.create({
      data: {
        companyId: actor.companyId,
        name: action.name.trim(),
        type: action.categoryType,
        icon: 'Circle',
        color: '#64748b',
        sortOrder: count,
      },
    });
    return { ok: true, reply: `Kategori ${row.name} ditambahkan ✅`, resourceId: row.id };
  }

  if (action.kind === 'update_category') {
    const row = await prisma.category.findFirst({ where: { id: action.categoryId, companyId: actor.companyId } });
    if (!row) return { ok: false, reply: 'Kategori tidak ditemukan.' };
    const lock = await requireCategoryWritable(actor.companyId, row.id);
    if (lock) return { ok: false, reply: lock.message };
    const updated = await prisma.category.update({ where: { id: row.id }, data: { name: action.name.trim() } });
    return { ok: true, reply: `Kategori ${updated.name} diperbarui ✅`, resourceId: updated.id };
  }

  if (action.kind === 'delete_category') {
    const row = await prisma.category.findFirst({ where: { id: action.categoryId, companyId: actor.companyId } });
    if (!row) return { ok: false, reply: 'Kategori tidak ditemukan.' };
    const lock = await requireCategoryWritable(actor.companyId, row.id);
    if (lock) return { ok: false, reply: lock.message };
    if (await prisma.transaction.count({ where: { companyId: actor.companyId, categoryId: row.id } })) {
      return { ok: false, reply: 'Kategori sedang digunakan dalam transaksi.' };
    }
    await prisma.category.delete({ where: { id: row.id } });
    return { ok: true, reply: 'Kategori dihapus ✅', resourceId: row.id };
  }

  if (action.kind === 'create_pocket') {
    const violation = await requireAllocationCategoryLimit(actor.companyId);
    if (violation) return { ok: false, reply: violation.message };
    const account = await prisma.account.findFirst({ where: { id: action.accountId, companyId: actor.companyId } });
    if (!account) return { ok: false, reply: 'Rekening tidak valid.' };
    const count = await prisma.allocationCategory.count({ where: { companyId: actor.companyId, kind: { not: ALLOCATION_KIND.UNALLOCATED } } });
    const row = await prisma.allocationCategory.create({
      data: {
        companyId: actor.companyId,
        accountId: account.id,
        name: action.name.trim(),
        kind: ALLOCATION_KIND.USER,
        sharePercent: 100,
        icon: 'Circle',
        color: '#64748b',
        sortOrder: count,
      },
    });
    return { ok: true, reply: `Kantong ${row.name} ditambahkan ✅`, resourceId: row.id };
  }

  if (action.kind === 'update_pocket') {
    const row = await prisma.allocationCategory.findFirst({
      where: { id: action.pocketId, companyId: actor.companyId, kind: ALLOCATION_KIND.USER },
    });
    if (!row) return { ok: false, reply: 'Kantong tidak ditemukan.' };
    const lock = await requireAllocationWritable(actor.companyId, row.id);
    if (lock) return { ok: false, reply: lock.message };
    const updated = await prisma.allocationCategory.update({
      where: { id: row.id },
      data: {
        ...(action.name?.trim() ? { name: action.name.trim() } : {}),
        ...(action.accountId ? { accountId: action.accountId } : {}),
      },
    });
    return { ok: true, reply: `Kantong ${updated.name} diperbarui ✅`, resourceId: updated.id };
  }

  if (action.kind === 'delete_pocket') {
    const row = await prisma.allocationCategory.findFirst({
      where: { id: action.pocketId, companyId: actor.companyId, kind: ALLOCATION_KIND.USER },
    });
    if (!row) return { ok: false, reply: 'Kantong tidak ditemukan.' };
    const lock = await requireAllocationWritable(actor.companyId, row.id);
    if (lock) return { ok: false, reply: lock.message };
    await prisma.$transaction(async (db) => {
      await db.budgetAllocation.deleteMany({ where: { allocationCategoryId: row.id, companyId: actor.companyId } });
      await db.allocationCategory.delete({ where: { id: row.id } });
    });
    return { ok: true, reply: 'Kantong dihapus ✅', resourceId: row.id };
  }

  if (action.kind === 'create_transfer') {
    const result = await createAccountTransfer({
      companyId: actor.companyId,
      userId: actor.userId,
      date: action.date,
      amount: action.amount,
      description: action.description,
      fromAccountId: action.fromAccountId,
      toAccountId: action.toAccountId,
    });
    return result.ok
      ? { ok: true, reply: `Transfer ${formatRp(action.amount)} berhasil ✅`, resourceId: result.value.id }
      : { ok: false, reply: `Gagal transfer: ${result.error}` };
  }

  if (action.kind === 'update_transaction') {
    const existing = await prisma.transaction.findFirst({
      where: { id: action.transactionId, companyId: actor.companyId },
      include: { transferAdminFeeFor: { select: { id: true } } },
    });
    if (!existing) return { ok: false, reply: 'Transaksi tidak ditemukan.' };
    if (existing.transferAdminFeeFor) {
      return { ok: false, reply: 'Biaya admin hanya dapat diubah dari transfer terkait.' };
    }
    if (!existing.accountId) return { ok: false, reply: 'Transaksi tidak memiliki rekening.' };
    const [accountLock, categoryLock] = await Promise.all([
      requireAccountWritable(actor.companyId, existing.accountId),
      requireCategoryWritable(actor.companyId, existing.categoryId),
    ]);
    const violation = accountLock || categoryLock;
    if (violation) return { ok: false, reply: violation.message };
    const updated = await prisma.$transaction(async (db) => {
      const row = await db.transaction.update({
        where: { id: existing.id },
        data: {
          ...(action.amount ? { amount: action.amount } : {}),
          ...(action.description ? { description: action.description.slice(0, 200) } : {}),
          ...(action.date ? { date: new Date(action.date) } : {}),
        },
      });
      await syncLedgerForTransaction(db, row);
      return row;
    });
    return {
      ok: true,
      reply: `Transaksi [${shortId(updated.id)}] berhasil diperbarui ✅`,
      resourceId: updated.id,
    };
  }

  if (action.kind === 'delete_transaction') {
    const existing = await prisma.transaction.findFirst({
      where: { id: action.transactionId, companyId: actor.companyId },
      include: { transferAdminFeeFor: { select: { id: true } } },
    });
    if (!existing) return { ok: false, reply: 'Transaksi tidak ditemukan.' };
    if (existing.transferAdminFeeFor) {
      return { ok: false, reply: 'Biaya admin hanya dapat dihapus dari transfer terkait.' };
    }
    if (existing.accountId) {
      const lock = await requireAccountWritable(actor.companyId, existing.accountId);
      if (lock) return { ok: false, reply: lock.message };
    }
    const categoryLock = await requireCategoryWritable(actor.companyId, existing.categoryId);
    if (categoryLock) return { ok: false, reply: categoryLock.message };
    await prisma.$transaction(async (db) => {
      await removeLedgerForTransaction(db, existing.id);
      await db.transaction.delete({ where: { id: existing.id } });
    });
    return { ok: true, reply: 'Transaksi berhasil dihapus ✅', resourceId: existing.id };
  }

  if (action.kind === 'delete_transfer') {
    const result = await deleteAccountTransfer(actor.companyId, action.transferId);
    return result.ok
      ? { ok: true, reply: 'Transfer berhasil dihapus ✅', resourceId: result.value.id }
      : { ok: false, reply: `Gagal menghapus: ${result.error}` };
  }

  if (action.kind === 'execute_recommendation') {
    const insights = await computeAllocationInsights(actor.companyId);
    const item = insights.recommendations[action.index - 1];
    if (!item) {
      return { ok: false, reply: 'Saran sudah berubah atau tidak tersedia. Ketik "cek saran transfer".' };
    }
    const result = await createAccountTransfer({
      companyId: actor.companyId,
      userId: actor.userId,
      date: new Date(),
      amount: item.amount,
      description: item.reason,
      fromAccountId: item.fromAccountId,
      toAccountId: item.toAccountId,
      recommendationId: item.id,
    });
    return result.ok
      ? { ok: true, reply: `Saran dijalankan: ${formatRp(item.amount)} ✅`, resourceId: result.value.id }
      : { ok: false, reply: `Gagal menjalankan saran: ${result.error}` };
  }

  if (action.kind === 'execute_all_recommendations') {
    let count = 0;
    let total = 0;
    for (let safety = 0; safety < 25; safety += 1) {
      const item = (await computeAllocationInsights(actor.companyId)).recommendations[0];
      if (!item) break;
      const result = await createAccountTransfer({
        companyId: actor.companyId,
        userId: actor.userId,
        date: new Date(),
        amount: item.amount,
        description: item.reason,
        fromAccountId: item.fromAccountId,
        toAccountId: item.toAccountId,
        recommendationId: item.id,
      });
      if (!result.ok) {
        return {
          ok: false,
          reply: `${count} saran dijalankan, lalu berhenti: ${result.error}`,
        };
      }
      count += 1;
      total += item.amount;
    }
    return {
      ok: true,
      reply: `${count} saran transfer dijalankan (total ${formatRp(total)}) ✅`,
    };
  }

  return { ok: false, reply: 'Aksi tidak dikenali.' };
}
