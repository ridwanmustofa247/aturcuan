import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  computeDebtStatus,
  createOpeningTransaction,
  debtDetailInclude,
  debtListInclude,
  parseDebtScheduleInput,
  removeOpeningTransaction,
  replaceDebtInstallments,
  resolveOpeningCategoryId,
  serializeDebt,
  syncOpeningTransaction,
} from '@/lib/debts';
import { removeLedgerForTransaction } from '@/lib/allocation-pockets';
import {
  requireFeature,
  requireTransactionQuota,
  subscriptionError,
} from '@/lib/subscription/enforce';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;

    const debt = await prisma.debt.findFirst({
      where: { id, companyId },
      include: debtDetailInclude,
    });

    if (!debt) {
      return NextResponse.json({ error: 'Data tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json(serializeDebt(debt));
  } catch (error) {
    console.error('GET /api/debts/[id]', error);
    return NextResponse.json({ error: 'Gagal memuat detail' }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;

    const existing = await prisma.debt.findFirst({
      where: { id, companyId },
      include: {
        contact: true,
        payments: { select: { amount: true, id: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Data tidak ditemukan' }, { status: 404 });
    }
    if (existing.status === 'CANCELED') {
      return NextResponse.json({ error: 'Data sudah dibatalkan' }, { status: 400 });
    }

    const body = await req.json();
    const cancel = body.status === 'CANCELED';

    if (cancel) {
      const debt = await prisma.$transaction(async (db) => {
        const openingId = existing.openingTransactionId;
        await db.debt.update({
          where: { id },
          data: {
            status: 'CANCELED',
            openingTransactionId: null,
          },
        });
        await removeOpeningTransaction(db, openingId);
        return db.debt.findUniqueOrThrow({
          where: { id },
          include: debtDetailInclude,
        });
      });
      await writeWorkspaceActivity({
        companyId,
        actorUserId: userId,
        action: 'UPDATE',
        resourceType: 'DEBT',
        resourceId: existing.id,
        title: existing.type === 'UTANG' ? 'Utang dibatalkan' : 'Piutang dibatalkan',
        description: existing.title,
        amount: existing.type === 'UTANG' ? -existing.amount : existing.amount,
        metadata: { type: existing.type, status: 'CANCELED' },
      });
      await invalidateCompanyData(companyId);
      return NextResponse.json(serializeDebt(debt));
    }

    const hasPayments = existing.payments.length > 0;
    const title = typeof body.title === 'string' ? body.title.trim() : existing.title;
    const description =
      typeof body.description === 'string' ? body.description.trim() : existing.description;
    const contactId =
      typeof body.contactId === 'string' ? body.contactId : existing.contactId;

    if (!title || title.length < 2) {
      return NextResponse.json({ error: 'Judul minimal 2 karakter' }, { status: 400 });
    }

    const contact = await prisma.contact.findFirst({ where: { id: contactId, companyId } });
    if (!contact) {
      return NextResponse.json({ error: 'Kontak tidak valid' }, { status: 400 });
    }

    // After payments: only soft fields
    if (hasPayments) {
      const debt = await prisma.debt.update({
        where: { id },
        data: { title, description, contactId },
        include: debtListInclude,
      });
      await writeWorkspaceActivity({
        companyId,
        actorUserId: userId,
        action: 'UPDATE',
        resourceType: 'DEBT',
        resourceId: existing.id,
        title: 'Utang/piutang diperbarui',
        description: title,
        amount: existing.type === 'UTANG' ? -existing.amount : existing.amount,
        metadata: { type: existing.type },
      });
      await invalidateCompanyData(companyId);
      return NextResponse.json(serializeDebt(debt));
    }

    const accountId =
      typeof body.accountId === 'string' && body.accountId
        ? body.accountId
        : existing.accountId || '';
    const allocationCategoryId =
      body.allocationCategoryId !== undefined
        ? typeof body.allocationCategoryId === 'string'
          ? body.allocationCategoryId
          : null
        : existing.openingTransactionId
          ? (
              await prisma.transaction.findUnique({
                where: { id: existing.openingTransactionId },
                select: { allocationCategoryId: true },
              })
            )?.allocationCategoryId ?? null
          : null;
    const amount = body.amount !== undefined ? Number(body.amount) : existing.amount;
    const issueDate = body.issueDate ? new Date(body.issueDate) : existing.issueDate;
    const dueDateInput =
      body.dueDate === null
        ? null
        : body.dueDate
          ? new Date(body.dueDate)
          : existing.dueDate;

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Nominal harus lebih dari 0' }, { status: 400 });
    }
    if (!accountId) {
      return NextResponse.json({ error: 'Rekening wajib dipilih' }, { status: 400 });
    }

    let schedule;
    try {
      schedule = parseDebtScheduleInput({
        tenorMonths: body.tenorMonths !== undefined ? body.tenorMonths : existing.tenorMonths,
        interestRatePercent:
          body.interestRatePercent !== undefined
            ? body.interestRatePercent
            : existing.interestRatePercent,
        interestPeriod:
          body.interestPeriod !== undefined ? body.interestPeriod : existing.interestPeriod,
        amount,
        issueDate,
        dueDate: dueDateInput,
      });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Data tenor/bunga tidak valid' },
        { status: 400 }
      );
    }

    const account = await prisma.account.findFirst({ where: { id: accountId, companyId } });
    if (!account) {
      return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
    }

    const needsOpening = !existing.openingTransactionId;
    if (needsOpening) {
      const quotaViolation = await requireTransactionQuota(companyId);
      if (quotaViolation) return subscriptionError(quotaViolation);
    }

    const debtType = existing.type as 'UTANG' | 'PIUTANG';
    const categoryId = await resolveOpeningCategoryId(companyId, debtType);
    const paid = existing.payments.reduce((s, p) => s + p.amount, 0);
    const status = computeDebtStatus(schedule.totalPayable, paid, existing.status);

    const debt = await prisma.$transaction(async (db) => {
      let openingTransactionId = existing.openingTransactionId;

      if (needsOpening) {
        const openingTx = await createOpeningTransaction(db, {
          companyId,
          userId,
          debtType,
          title,
          contactName: contact.name,
          amount,
          issueDate,
          accountId,
          categoryId,
          allocationCategoryId,
        });
        openingTransactionId = openingTx.id;
      } else if (openingTransactionId) {
        await syncOpeningTransaction(db, {
          openingTransactionId,
          companyId,
          debtType,
          title,
          contactName: contact.name,
          amount,
          issueDate,
          accountId,
          categoryId,
          allocationCategoryId,
        });
      }

      await db.debt.update({
        where: { id },
        data: {
          title,
          description,
          contactId,
          amount,
          tenorMonths: schedule.tenorMonths,
          interestRatePercent: schedule.interestRatePercent,
          interestPeriod: schedule.interestPeriod,
          totalInterest: schedule.totalInterest,
          totalPayable: schedule.totalPayable,
          issueDate,
          dueDate: schedule.dueDate,
          status,
          accountId,
          openingTransactionId,
        },
      });

      await replaceDebtInstallments(db, id, schedule.installments);

      return db.debt.findUniqueOrThrow({
        where: { id },
        include: debtListInclude,
      });
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'UPDATE',
      resourceType: 'DEBT',
      resourceId: existing.id,
      title: 'Utang/piutang diperbarui',
      description: title,
      amount: existing.type === 'UTANG' ? -amount : amount,
      metadata: { type: existing.type },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json(serializeDebt(debt));
  } catch (error) {
    console.error('PUT /api/debts/[id]', error);
    if (error instanceof Error && error.message.includes('kantong')) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Gagal memperbarui data' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;

    const existing = await prisma.debt.findFirst({
      where: { id, companyId },
      include: {
        payments: true,
        installments: true,
        openingTransaction: true,
      },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Data tidak ditemukan' }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      for (const payment of existing.payments) {
        if (payment.transactionId) {
          await removeLedgerForTransaction(tx, payment.transactionId);
          await tx.transaction.delete({ where: { id: payment.transactionId } }).catch(() => null);
        }
      }
      await tx.debtPayment.deleteMany({ where: { debtId: id } });
      await tx.debtInstallment.deleteMany({ where: { debtId: id } });
      await tx.debt.update({
        where: { id },
        data: { openingTransactionId: null },
      });
      await removeOpeningTransaction(tx, existing.openingTransactionId);
      await tx.debt.delete({ where: { id } });
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'DELETE',
      resourceType: 'DEBT',
      resourceId: existing.id,
      title: existing.type === 'UTANG' ? 'Utang dihapus' : 'Piutang dihapus',
      description: existing.title,
      amount: existing.type === 'UTANG' ? -existing.amount : existing.amount,
      metadata: {
        type: existing.type,
        snapshot:
          existing.payments.length > 0
            ? { version: 1, restorable: false, restoreReason: 'Memiliki riwayat pembayaran' }
            : {
                version: 1,
                companyId: existing.companyId,
                debt: {
                  id: existing.id,
                  companyId: existing.companyId,
                  contactId: existing.contactId,
                  type: existing.type,
                  title: existing.title,
                  description: existing.description,
                  amount: existing.amount,
                  tenorMonths: existing.tenorMonths,
                  interestRatePercent: existing.interestRatePercent,
                  interestPeriod: existing.interestPeriod,
                  totalInterest: existing.totalInterest,
                  totalPayable: existing.totalPayable,
                  issueDate: existing.issueDate.toISOString(),
                  dueDate: existing.dueDate?.toISOString() ?? null,
                  status: existing.status,
                  accountId: existing.accountId,
                  createdById: existing.createdById,
                  createdAt: existing.createdAt.toISOString(),
                },
                openingTransaction: existing.openingTransaction
                  ? {
                      id: existing.openingTransaction.id,
                      date: existing.openingTransaction.date.toISOString(),
                      amount: existing.openingTransaction.amount,
                      description: existing.openingTransaction.description,
                      type: existing.openingTransaction.type,
                      categoryId: existing.openingTransaction.categoryId,
                      accountId: existing.openingTransaction.accountId,
                      allocationCategoryId: existing.openingTransaction.allocationCategoryId,
                      companyId: existing.openingTransaction.companyId,
                      createdById: existing.openingTransaction.createdById,
                      createdAt: existing.openingTransaction.createdAt.toISOString(),
                    }
                  : null,
                installments: existing.installments.map((installment) => ({
                  id: installment.id,
                  sequence: installment.sequence,
                  dueDate: installment.dueDate.toISOString(),
                  principalDue: installment.principalDue,
                  interestDue: installment.interestDue,
                  amountDue: installment.amountDue,
                  paidAmount: installment.paidAmount,
                  status: installment.status,
                })),
              },
      },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/debts/[id]', error);
    return NextResponse.json({ error: 'Gagal menghapus data' }, { status: 500 });
  }
}
