import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ensureDebtSettlementCategories } from '@/lib/bootstrap-company';
import {
  applyPaymentAllocation,
  computeDebtStatus,
  debtDetailInclude,
  debtPayableAmount,
  getDebtPaidTotal,
  resolveDebtPocket,
  resyncInstallmentsFromPayments,
  serializeDebt,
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

    const debt = await prisma.debt.findFirst({ where: { id, companyId } });
    if (!debt) {
      return NextResponse.json({ error: 'Data tidak ditemukan' }, { status: 404 });
    }

    const payments = await prisma.debtPayment.findMany({
      where: { debtId: id, companyId },
      include: { account: true, transaction: true, installment: true },
      orderBy: { date: 'desc' },
    });

    return NextResponse.json({ payments });
  } catch (error) {
    console.error('GET /api/debts/[id]/payments', error);
    return NextResponse.json({ error: 'Gagal memuat pembayaran' }, { status: 500 });
  }
}

export async function POST(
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

    const debt = await prisma.debt.findFirst({
      where: { id, companyId },
      include: { contact: true },
    });
    if (!debt) {
      return NextResponse.json({ error: 'Data tidak ditemukan' }, { status: 404 });
    }
    if (debt.status === 'CANCELED' || debt.status === 'PAID') {
      return NextResponse.json({ error: 'Data ini tidak bisa menerima pembayaran' }, { status: 400 });
    }

    const body = await req.json();
    const settleRemaining = Boolean(body.settleRemaining);
    const accountId = typeof body.accountId === 'string' ? body.accountId : '';
    const allocationCategoryId =
      typeof body.allocationCategoryId === 'string' ? body.allocationCategoryId : null;
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    const date = body.date ? new Date(body.date) : new Date();
    const installmentId =
      typeof body.installmentId === 'string' && body.installmentId
        ? body.installmentId
        : null;

    const paid = await getDebtPaidTotal(id);
    const payable = debtPayableAmount(debt);
    const remaining = Math.max(0, payable - paid);

    let amount = Number(body.amount);
    if (settleRemaining) {
      amount = remaining;
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Nominal pembayaran harus lebih dari 0' }, { status: 400 });
    }
    if (!accountId) {
      return NextResponse.json({ error: 'Rekening wajib dipilih' }, { status: 400 });
    }
    if (amount - remaining > 0.01) {
      return NextResponse.json(
        { error: `Pembayaran melebihi sisa (${remaining})` },
        { status: 400 }
      );
    }

    if (installmentId) {
      const inst = await prisma.debtInstallment.findFirst({
        where: { id: installmentId, debtId: id },
      });
      if (!inst) {
        return NextResponse.json({ error: 'Angsuran tidak valid' }, { status: 400 });
      }
    }

    const account = await prisma.account.findFirst({ where: { id: accountId, companyId } });
    if (!account) {
      return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
    }

    const pocketResult = await resolveDebtPocket(prisma, {
      companyId,
      accountId,
      allocationCategoryId,
    });
    if (!pocketResult.ok) {
      return NextResponse.json({ error: pocketResult.error }, { status: 400 });
    }

    const quotaViolation = await requireTransactionQuota(companyId);
    if (quotaViolation) return subscriptionError(quotaViolation);

    const categories = await ensureDebtSettlementCategories(companyId);
    const isUtang = debt.type === 'UTANG';
    const txType = isUtang ? 'EXPENSE' : 'INCOME';
    const categoryId = isUtang ? categories.expenseCategoryId : categories.incomeCategoryId;
    const txDescription = isUtang
      ? `Bayar utang: ${debt.title} · ${debt.contact.name}`
      : `Terima piutang: ${debt.title} · ${debt.contact.name}`;

    const result = await prisma.$transaction(async (db) => {
      const createdTx = await db.transaction.create({
        data: {
          date,
          amount,
          description: note ? `${txDescription} (${note})` : txDescription,
          type: txType,
          categoryId,
          accountId,
          allocationCategoryId: pocketResult.allocationCategoryId,
          companyId,
          createdById: userId,
        },
        include: { category: true, account: true },
      });

      await removeLedgerForTransaction(db, createdTx.id);

      const { primaryInstallmentId } = await applyPaymentAllocation(
        db,
        id,
        amount,
        installmentId
      );

      const payment = await db.debtPayment.create({
        data: {
          debtId: id,
          companyId,
          amount,
          date,
          note: note || null,
          accountId,
          installmentId: primaryInstallmentId,
          transactionId: createdTx.id,
          createdById: userId,
        },
        include: { account: true, transaction: true, installment: true },
      });

      const newPaid = paid + amount;
      const status = computeDebtStatus(payable, newPaid);
      await db.debt.update({
        where: { id },
        data: { status },
      });

      const refreshed = await db.debt.findUniqueOrThrow({
        where: { id },
        include: debtDetailInclude,
      });

      return { payment, debt: serializeDebt(refreshed) };
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'CREATE',
      resourceType: 'TRANSACTION',
      resourceId: result.payment.transactionId,
      title: debt.type === 'UTANG' ? 'Pembayaran utang dicatat' : 'Penerimaan piutang dicatat',
      description: result.payment.note || debt.title,
      amount: debt.type === 'UTANG' ? -result.payment.amount : result.payment.amount,
      metadata: {
        type: txType,
        debtType: debt.type,
        debtId: id,
        paymentId: result.payment.id,
        accountName: result.payment.account?.name,
      },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error('POST /api/debts/[id]/payments', error);
    return NextResponse.json({ error: 'Gagal mencatat pembayaran' }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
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

    const { id: debtId } = await params;

    const { searchParams } = new URL(req.url);
    const paymentId = searchParams.get('paymentId');
    if (!paymentId) {
      return NextResponse.json({ error: 'paymentId wajib' }, { status: 400 });
    }

    const payment = await prisma.debtPayment.findFirst({
      where: { id: paymentId, debtId, companyId },
      include: {
        account: { select: { name: true } },
        transaction: true,
        installment: true,
      },
    });
    if (!payment) {
      return NextResponse.json({ error: 'Pembayaran tidak ditemukan' }, { status: 404 });
    }

    const debt = await prisma.debt.findFirst({ where: { id: debtId, companyId } });
    if (!debt) {
      return NextResponse.json({ error: 'Data tidak ditemukan' }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      if (payment.transactionId) {
        await removeLedgerForTransaction(tx, payment.transactionId);
        await tx.transaction.delete({ where: { id: payment.transactionId } }).catch(() => null);
      }
      await tx.debtPayment.delete({ where: { id: paymentId } });
      await resyncInstallmentsFromPayments(tx, debtId);
      const paid = await tx.debtPayment.aggregate({
        where: { debtId },
        _sum: { amount: true },
      });
      const status =
        debt.status === 'CANCELED'
          ? 'CANCELED'
          : computeDebtStatus(debtPayableAmount(debt), paid._sum.amount || 0);
      await tx.debt.update({ where: { id: debtId }, data: { status } });
    });

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'DELETE',
      resourceType: 'DEBT_PAYMENT',
      resourceId: payment.transactionId || payment.id,
      title: debt.type === 'UTANG' ? 'Pembayaran utang dihapus' : 'Penerimaan piutang dihapus',
      description: payment.note || debt.title,
      amount: debt.type === 'UTANG' ? -payment.amount : payment.amount,
      metadata: {
        debtType: debt.type,
        debtId,
        paymentId: payment.id,
        accountName: payment.account?.name,
        snapshot: {
          version: 1,
          companyId,
          payment: {
            id: payment.id,
            debtId: payment.debtId,
            companyId: payment.companyId,
            amount: payment.amount,
            date: payment.date.toISOString(),
            note: payment.note,
            accountId: payment.accountId,
            installmentId: payment.installmentId,
            transactionId: payment.transactionId,
            createdById: payment.createdById,
            createdAt: payment.createdAt.toISOString(),
          },
          transaction: payment.transaction
            ? {
                id: payment.transaction.id,
                date: payment.transaction.date.toISOString(),
                amount: payment.transaction.amount,
                description: payment.transaction.description,
                type: payment.transaction.type,
                categoryId: payment.transaction.categoryId,
                accountId: payment.transaction.accountId,
                allocationCategoryId: payment.transaction.allocationCategoryId,
                companyId: payment.transaction.companyId,
                createdById: payment.transaction.createdById,
                createdAt: payment.transaction.createdAt.toISOString(),
              }
            : null,
        },
      },
    });
    await invalidateCompanyData(companyId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/debts/[id]/payments', error);
    return NextResponse.json({ error: 'Gagal menghapus pembayaran' }, { status: 500 });
  }
}
