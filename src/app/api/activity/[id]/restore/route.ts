import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';
import { prisma } from '@/lib/prisma';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { removeLedgerForTransaction, syncLedgerForTransaction } from '@/lib/allocation-pockets';
import { computeDebtStatus, debtPayableAmount, resyncInstallmentsFromPayments } from '@/lib/debts';
import { ensureTransferFeeCategory } from '@/lib/transfers';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

type JsonObject = Record<string, unknown>;

class RestoreFailure extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function objectValue(value: unknown): JsonObject | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function stringValue(value: unknown, field: string): string;
function stringValue(value: unknown, field: string, required: true): string;
function stringValue(value: unknown, field: string, required: false): string | null;
function stringValue(value: unknown, field: string, required = true) {
  if (typeof value === 'string' && value.trim()) return value;
  if (!required && (value === null || value === undefined || value === '')) return null;
  throw new RestoreFailure(`Snapshot ${field} tidak valid`);
}

function numberValue(value: unknown, field: string) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new RestoreFailure(`Snapshot ${field} tidak valid`);
  return number;
}

function dateValue(value: unknown, field: string): Date;
function dateValue(value: unknown, field: string, required: true): Date;
function dateValue(value: unknown, field: string, required: false): Date | null;
function dateValue(value: unknown, field: string, required = true) {
  if (!required && (value === null || value === undefined || value === '')) return null;
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime())) throw new RestoreFailure(`Snapshot ${field} tidak valid`);
  return date;
}

function parseMetadata(value: string | null) {
  if (!value) return null;
  try {
    return objectValue(JSON.parse(value));
  } catch {
    return null;
  }
}

function snapshotFromMetadata(metadata: JsonObject | null) {
  const snapshot = objectValue(metadata?.snapshot);
  if (!snapshot || snapshot.version !== 1) return null;
  if (snapshot.restorable === false) return null;
  return snapshot;
}

function jsonInput(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === null || value === undefined) return undefined;
  return value as Prisma.InputJsonValue;
}

function restoredTitle(resourceType: string) {
  if (resourceType === 'DEBT_PAYMENT') return 'Pembayaran utang/piutang dipulihkan';
  if (resourceType === 'TRANSACTION') return 'Transaksi dipulihkan';
  if (resourceType === 'TRANSFER') return 'Transfer antar rekening dipulihkan';
  if (resourceType === 'ACCOUNT') return 'Rekening dipulihkan';
  if (resourceType === 'POCKET') return 'Kantong dipulihkan';
  if (resourceType === 'DEBT') return 'Utang/piutang dipulihkan';
  return 'Data dipulihkan';
}

async function restoreResource(
  db: Prisma.TransactionClient,
  resourceType: string,
  snapshot: JsonObject,
  companyId: string,
  userId: string
) {
  if (snapshot.companyId !== companyId) {
    throw new RestoreFailure('Snapshot bukan milik workspace ini', 403);
  }

  if (resourceType === 'DEBT_PAYMENT') {
    const payment = objectValue(snapshot.payment);
    if (!payment) throw new RestoreFailure('Snapshot pembayaran tidak lengkap');
    const paymentId = stringValue(payment.id, 'payment.id');
    const debtId = stringValue(payment.debtId, 'payment.debtId');
    const existingPayment = await db.debtPayment.findFirst({ where: { id: paymentId, companyId } });
    if (existingPayment) throw new RestoreFailure('Pembayaran sudah ada, jadi tidak perlu dipulihkan', 409);

    const debt = await db.debt.findFirst({ where: { id: debtId, companyId } });
    if (!debt) throw new RestoreFailure('Utang/piutang pembayaran sudah tidak tersedia', 409);
    const accountId = stringValue(payment.accountId, 'payment.accountId');
    const account = await db.account.findFirst({ where: { id: accountId, companyId } });
    if (!account) throw new RestoreFailure('Rekening pembayaran sudah tidak tersedia', 409);

    const installmentId = stringValue(payment.installmentId, 'payment.installmentId', false);
    if (installmentId) {
      const installment = await db.debtInstallment.findFirst({
        where: { id: installmentId, debtId },
      });
      if (!installment) throw new RestoreFailure('Angsuran pembayaran sudah tidak tersedia', 409);
    }

    const transaction = objectValue(snapshot.transaction);
    const transactionId = stringValue(payment.transactionId, 'payment.transactionId', false);
    if (transactionId && !transaction) {
      throw new RestoreFailure('Snapshot transaksi pembayaran tidak lengkap');
    }
    if (transaction) {
      const restoredTransactionId = stringValue(transaction.id, 'transaction.id');
      if (transactionId && restoredTransactionId !== transactionId) {
        throw new RestoreFailure('Snapshot transaksi pembayaran tidak cocok');
      }
      const existingTransaction = await db.transaction.findFirst({
        where: { id: restoredTransactionId, companyId },
      });
      if (existingTransaction) throw new RestoreFailure('Transaksi pembayaran sudah ada', 409);
      const categoryId = stringValue(transaction.categoryId, 'transaction.categoryId');
      const category = await db.category.findFirst({ where: { id: categoryId, companyId } });
      if (!category) throw new RestoreFailure('Kategori pembayaran sudah tidak tersedia', 409);
      const transactionAccountId = stringValue(transaction.accountId, 'transaction.accountId', false);
      if (transactionAccountId) {
        const transactionAccount = await db.account.findFirst({
          where: { id: transactionAccountId, companyId },
        });
        if (!transactionAccount) throw new RestoreFailure('Rekening transaksi pembayaran sudah tidak tersedia', 409);
      }
      const transactionPocketId = stringValue(
        transaction.allocationCategoryId,
        'transaction.allocationCategoryId',
        false
      );
      if (transactionPocketId) {
        const pocket = await db.allocationCategory.findFirst({
          where: { id: transactionPocketId, companyId },
        });
        if (!pocket) throw new RestoreFailure('Kantong pembayaran sudah tidak tersedia', 409);
      }
      await db.transaction.create({
        data: {
          id: restoredTransactionId,
          date: dateValue(transaction.date, 'transaction.date'),
          amount: numberValue(transaction.amount, 'transaction.amount'),
          description: stringValue(transaction.description, 'transaction.description'),
          type: stringValue(transaction.type, 'transaction.type'),
          categoryId,
          accountId: transactionAccountId,
          allocationCategoryId: transactionPocketId,
          companyId,
          createdById: stringValue(transaction.createdById, 'transaction.createdById', false) || userId,
        },
      });
      await removeLedgerForTransaction(db, restoredTransactionId);
    }

    const createdPayment = await db.debtPayment.create({
      data: {
        id: paymentId,
        debtId,
        companyId,
        amount: numberValue(payment.amount, 'payment.amount'),
        date: dateValue(payment.date, 'payment.date'),
        note: stringValue(payment.note, 'payment.note', false),
        accountId,
        installmentId,
        transactionId: transactionId || null,
        createdById: stringValue(payment.createdById, 'payment.createdById', false) || userId,
        createdAt: dateValue(payment.createdAt, 'payment.createdAt', false) || new Date(),
      },
    });
    await resyncInstallmentsFromPayments(db, debtId);
    const paid = await db.debtPayment.aggregate({
      where: { debtId },
      _sum: { amount: true },
    });
    const status =
      debt.status === 'CANCELED'
        ? 'CANCELED'
        : computeDebtStatus(debtPayableAmount(debt), paid._sum.amount || 0);
    await db.debt.update({ where: { id: debtId }, data: { status } });
    return {
      description: createdPayment.note || 'Pembayaran utang/piutang',
      amount: debt.type === 'UTANG' ? -createdPayment.amount : createdPayment.amount,
    };
  }
  if (resourceType === 'TRANSACTION') {
    const id = stringValue(snapshot.id, 'id');
    const existing = await db.transaction.findFirst({ where: { id, companyId } });
    if (existing) throw new RestoreFailure('Transaksi sudah ada, jadi tidak perlu dipulihkan', 409);

    const categoryId = stringValue(snapshot.categoryId, 'categoryId');
    const category = await db.category.findFirst({ where: { id: categoryId, companyId } });
    if (!category) throw new RestoreFailure('Kategori transaksi sudah tidak tersedia', 409);

    const accountId = stringValue(snapshot.accountId, 'accountId', false);
    if (accountId) {
      const account = await db.account.findFirst({ where: { id: accountId, companyId } });
      if (!account) throw new RestoreFailure('Rekening transaksi sudah tidak tersedia', 409);
    }

    const allocationCategoryId = stringValue(
      snapshot.allocationCategoryId,
      'allocationCategoryId',
      false
    );
    if (allocationCategoryId) {
      const pocket = await db.allocationCategory.findFirst({
        where: { id: allocationCategoryId, companyId },
      });
      if (!pocket) throw new RestoreFailure('Kantong transaksi sudah tidak tersedia', 409);
    }

    const type = stringValue(snapshot.type, 'type');
    const created = await db.transaction.create({
      data: {
        id,
        date: dateValue(snapshot.date, 'date'),
        amount: numberValue(snapshot.amount, 'amount'),
        description: stringValue(snapshot.description, 'description'),
        type,
        categoryId,
        accountId,
        allocationCategoryId,
        companyId,
        createdById: stringValue(snapshot.createdById, 'createdById', false) || userId,
      },
    });
    await syncLedgerForTransaction(db, created, {
      allocateIncome: type === 'INCOME' ? snapshot.allocateIncome !== false : undefined,
    });
    return { description: created.description, amount: type === 'INCOME' ? created.amount : -created.amount };
  }

  if (resourceType === 'TRANSFER') {
    const id = stringValue(snapshot.id, 'id');
    const existing = await db.accountTransfer.findFirst({ where: { id, companyId } });
    if (existing) throw new RestoreFailure('Transfer sudah ada, jadi tidak perlu dipulihkan', 409);

    const fromAccountId = stringValue(snapshot.fromAccountId, 'fromAccountId');
    const toAccountId = stringValue(snapshot.toAccountId, 'toAccountId');
    const fromAllocationCategoryId = stringValue(
      snapshot.fromAllocationCategoryId,
      'fromAllocationCategoryId',
      false
    );
    const accounts = await db.account.findMany({
      where: { companyId, id: { in: [fromAccountId, toAccountId] } },
      select: { id: true },
    });
    if (accounts.length !== 2) throw new RestoreFailure('Rekening transfer sudah tidak tersedia', 409);
    if (fromAllocationCategoryId) {
      const pocket = await db.allocationCategory.findFirst({
        where: { id: fromAllocationCategoryId, companyId, accountId: fromAccountId },
        select: { id: true },
      });
      if (!pocket) {
        throw new RestoreFailure('Kantong sumber transfer sudah tidak tersedia', 409);
      }
    }

    const recommendationDetails = jsonInput(snapshot.recommendationDetails);
    const adminFee =
      snapshot.adminFee === null || snapshot.adminFee === undefined
        ? 0
        : numberValue(snapshot.adminFee, 'adminFee');
    if (adminFee < 0) throw new RestoreFailure('Snapshot adminFee tidak valid');

    const restoredTransfer = await db.accountTransfer.create({
      data: {
        id,
        date: dateValue(snapshot.date, 'date'),
        amount: numberValue(snapshot.amount, 'amount'),
        adminFee,
        description: stringValue(snapshot.description, 'description'),
        fromAccountId,
        fromAllocationCategoryId,
        toAccountId,
        companyId,
        createdById: stringValue(snapshot.createdById, 'createdById', false) || userId,
        purpose: stringValue(snapshot.purpose, 'purpose', false),
        recommendationId: stringValue(snapshot.recommendationId, 'recommendationId', false),
        recommendationAmount:
          snapshot.recommendationAmount === null || snapshot.recommendationAmount === undefined
            ? null
            : numberValue(snapshot.recommendationAmount, 'recommendationAmount'),
        ...(recommendationDetails ? { recommendationDetails } : {}),
      },
    });
    if (adminFee > 0) {
      const feeCategory = await ensureTransferFeeCategory(db, companyId);
      const feeTransaction = await db.transaction.create({
        data: {
          date: restoredTransfer.date,
          amount: adminFee,
          description: `Biaya admin transfer ${restoredTransfer.description}`,
          type: 'EXPENSE',
          categoryId: feeCategory.id,
          accountId: restoredTransfer.fromAccountId,
          allocationCategoryId: restoredTransfer.fromAllocationCategoryId,
          companyId,
          createdById: restoredTransfer.createdById,
          transferAdminFeeForId: restoredTransfer.id,
        },
      });
      await syncLedgerForTransaction(db, feeTransaction);
    }
    return {
      description: stringValue(snapshot.description, 'description'),
      amount: -(numberValue(snapshot.amount, 'amount') + adminFee),
    };
  }

  if (resourceType === 'ACCOUNT') {
    const id = stringValue(snapshot.id, 'id');
    const existing = await db.account.findFirst({ where: { id, companyId } });
    if (existing) throw new RestoreFailure('Rekening sudah ada, jadi tidak perlu dipulihkan', 409);

    const accountGroupId = stringValue(snapshot.accountGroupId, 'accountGroupId', false);
    if (accountGroupId) {
      const group = await db.accountGroup.findFirst({ where: { id: accountGroupId, companyId } });
      if (!group) throw new RestoreFailure('Grup rekening sudah tidak tersedia', 409);
    }

    const created = await db.account.create({
      data: {
        id,
        name: stringValue(snapshot.name, 'name'),
        type: stringValue(snapshot.type, 'type'),
        initialBalance: numberValue(snapshot.initialBalance, 'initialBalance'),
        color: stringValue(snapshot.color, 'color', false),
        sortOrder: numberValue(snapshot.sortOrder, 'sortOrder'),
        companyId,
        accountGroupId,
      },
    });
    return { description: created.name, amount: created.initialBalance };
  }

  if (resourceType === 'POCKET') {
    const id = stringValue(snapshot.id, 'id');
    const existing = await db.allocationCategory.findFirst({ where: { id, companyId } });
    if (existing) throw new RestoreFailure('Kantong sudah ada, jadi tidak perlu dipulihkan', 409);

    const accountId = stringValue(snapshot.accountId, 'accountId', false);
    if (accountId) {
      const account = await db.account.findFirst({ where: { id: accountId, companyId } });
      if (!account) throw new RestoreFailure('Rekening kantong sudah tidak tersedia', 409);
    }
    const allocationGroupId = stringValue(snapshot.allocationGroupId, 'allocationGroupId', false);
    if (allocationGroupId) {
      const group = await db.allocationGroup.findFirst({ where: { id: allocationGroupId, companyId } });
      if (!group) throw new RestoreFailure('Grup kantong sudah tidak tersedia', 409);
    }

    const created = await db.allocationCategory.create({
      data: {
        id,
        name: stringValue(snapshot.name, 'name'),
        color: stringValue(snapshot.color, 'color', false),
        icon: stringValue(snapshot.icon, 'icon', false),
        sortOrder: numberValue(snapshot.sortOrder, 'sortOrder'),
        kind: stringValue(snapshot.kind, 'kind'),
        sharePercent: numberValue(snapshot.sharePercent, 'sharePercent'),
        companyId,
        accountId,
        allocationGroupId,
      },
    });

    const budgets = Array.isArray(snapshot.budgets) ? snapshot.budgets : [];
    const budgetRows = budgets
      .map((value) => objectValue(value))
      .filter((value): value is JsonObject => Boolean(value))
      .map((budget) => ({
        id: stringValue(budget.id, 'budget.id'),
        allocationCategoryId: id,
        companyId,
        mode: stringValue(budget.mode, 'budget.mode'),
        percentage: numberValue(budget.percentage, 'budget.percentage'),
        nominalAmount: numberValue(budget.nominalAmount, 'budget.nominalAmount'),
        period: stringValue(budget.period, 'budget.period'),
      }));
    if (budgetRows.length) await db.budgetAllocation.createMany({ data: budgetRows });
    return { description: created.name, amount: 0 };
  }

  if (resourceType === 'DEBT') {
    const debt = objectValue(snapshot.debt);
    if (!debt) throw new RestoreFailure('Snapshot utang/piutang tidak lengkap');
    const id = stringValue(debt.id, 'debt.id');
    const existing = await db.debt.findFirst({ where: { id, companyId } });
    if (existing) throw new RestoreFailure('Utang/piutang sudah ada, jadi tidak perlu dipulihkan', 409);

    const contactId = stringValue(debt.contactId, 'debt.contactId');
    const contact = await db.contact.findFirst({ where: { id: contactId, companyId } });
    if (!contact) throw new RestoreFailure('Kontak utang/piutang sudah tidak tersedia', 409);
    const accountId = stringValue(debt.accountId, 'debt.accountId', false);
    if (accountId) {
      const account = await db.account.findFirst({ where: { id: accountId, companyId } });
      if (!account) throw new RestoreFailure('Rekening utang/piutang sudah tidak tersedia', 409);
    }

    const opening = objectValue(snapshot.openingTransaction);
    if (opening) {
      const openingId = stringValue(opening.id, 'openingTransaction.id');
      const openingExists = await db.transaction.findFirst({ where: { id: openingId, companyId } });
      if (openingExists) throw new RestoreFailure('Transaksi pembuka utang/piutang sudah ada', 409);
      const categoryId = stringValue(opening.categoryId, 'openingTransaction.categoryId');
      const category = await db.category.findFirst({ where: { id: categoryId, companyId } });
      if (!category) throw new RestoreFailure('Kategori transaksi pembuka sudah tidak tersedia', 409);
      const openingAccountId = stringValue(opening.accountId, 'openingTransaction.accountId', false);
      if (openingAccountId) {
        const openingAccount = await db.account.findFirst({ where: { id: openingAccountId, companyId } });
        if (!openingAccount) throw new RestoreFailure('Rekening transaksi pembuka sudah tidak tersedia', 409);
      }
      const openingPocketId = stringValue(
        opening.allocationCategoryId,
        'openingTransaction.allocationCategoryId',
        false
      );
      if (openingPocketId) {
        const pocket = await db.allocationCategory.findFirst({ where: { id: openingPocketId, companyId } });
        if (!pocket) throw new RestoreFailure('Kantong transaksi pembuka sudah tidak tersedia', 409);
      }
      await db.transaction.create({
        data: {
          id: openingId,
          date: dateValue(opening.date, 'openingTransaction.date'),
          amount: numberValue(opening.amount, 'openingTransaction.amount'),
          description: stringValue(opening.description, 'openingTransaction.description'),
          type: stringValue(opening.type, 'openingTransaction.type'),
          categoryId,
          accountId: openingAccountId,
          allocationCategoryId: openingPocketId,
          companyId,
          createdById: stringValue(opening.createdById, 'openingTransaction.createdById', false) || userId,
          createdAt: dateValue(opening.createdAt, 'openingTransaction.createdAt', false) || new Date(),
        },
      });
      await removeLedgerForTransaction(db, openingId);
    }

    const createdDebt = await db.debt.create({
      data: {
        id,
        companyId,
        contactId,
        type: stringValue(debt.type, 'debt.type'),
        title: stringValue(debt.title, 'debt.title'),
        description: stringValue(debt.description, 'debt.description', false) || '',
        amount: numberValue(debt.amount, 'debt.amount'),
        tenorMonths: debt.tenorMonths === null || debt.tenorMonths === undefined ? null : numberValue(debt.tenorMonths, 'debt.tenorMonths'),
        interestRatePercent: numberValue(debt.interestRatePercent, 'debt.interestRatePercent'),
        interestPeriod: stringValue(debt.interestPeriod, 'debt.interestPeriod'),
        totalInterest: numberValue(debt.totalInterest, 'debt.totalInterest'),
        totalPayable: numberValue(debt.totalPayable, 'debt.totalPayable'),
        issueDate: dateValue(debt.issueDate, 'debt.issueDate'),
        dueDate: dateValue(debt.dueDate, 'debt.dueDate', false),
        status: stringValue(debt.status, 'debt.status'),
        accountId,
        openingTransactionId: opening ? stringValue(opening.id, 'openingTransaction.id') : null,
        createdById: stringValue(debt.createdById, 'debt.createdById', false) || userId,
        createdAt: dateValue(debt.createdAt, 'debt.createdAt', false) || new Date(),
      },
    });

    const installments = Array.isArray(snapshot.installments) ? snapshot.installments : [];
    const installmentRows = installments
      .map((value) => objectValue(value))
      .filter((value): value is JsonObject => Boolean(value))
      .map((installment) => ({
        id: stringValue(installment.id, 'installment.id'),
        debtId: createdDebt.id,
        sequence: numberValue(installment.sequence, 'installment.sequence'),
        dueDate: dateValue(installment.dueDate, 'installment.dueDate'),
        principalDue: numberValue(installment.principalDue, 'installment.principalDue'),
        interestDue: numberValue(installment.interestDue, 'installment.interestDue'),
        amountDue: numberValue(installment.amountDue, 'installment.amountDue'),
        paidAmount: numberValue(installment.paidAmount, 'installment.paidAmount'),
        status: stringValue(installment.status, 'installment.status'),
      }));
    if (installmentRows.length) await db.debtInstallment.createMany({ data: installmentRows });
    return {
      description: createdDebt.title,
      amount: createdDebt.type === 'UTANG' ? -createdDebt.amount : createdDebt.amount,
    };
  }

  throw new RestoreFailure('Jenis data ini belum bisa dipulihkan', 400);
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER'] });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;

    const { id } = await params;
    const log = await prisma.workspaceActivityLog.findFirst({ where: { id, companyId } });
    if (!log) return NextResponse.json({ error: 'Log aktivitas tidak ditemukan' }, { status: 404 });
    if (log.action !== 'DELETE') {
      return NextResponse.json({ error: 'Hanya penghapusan yang bisa dipulihkan' }, { status: 400 });
    }

    const metadata = parseMetadata(log.metadataJson);
    const snapshot = snapshotFromMetadata(metadata);
    if (!snapshot) {
      return NextResponse.json(
        { error: 'Data ini belum memiliki snapshot yang bisa dipulihkan' },
        { status: 400 }
      );
    }

    const alreadyRestored = await prisma.workspaceActivityLog.findFirst({
      where: {
        companyId,
        action: 'RESTORE',
        resourceType: log.resourceType,
        resourceId: log.resourceId,
        createdAt: { gt: log.createdAt },
      },
      select: { id: true },
    });
    if (alreadyRestored) {
      return NextResponse.json({ error: 'Data ini sudah dipulihkan sebelumnya' }, { status: 409 });
    }

    const result = await prisma.$transaction((db) =>
      restoreResource(db, log.resourceType, snapshot, companyId, userId)
    );

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'RESTORE',
      resourceType: log.resourceType,
      resourceId: log.resourceId,
      title: restoredTitle(log.resourceType),
      description: result.description,
      amount: result.amount,
      metadata: { restoredFromActivityId: log.id, type: metadata?.type || null },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json({ ok: true, message: 'Data berhasil dipulihkan' });
  } catch (error) {
    console.error('POST /api/activity/[id]/restore', error);
    if (error instanceof RestoreFailure) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: 'Gagal memulihkan data' }, { status: 500 });
  }
}
