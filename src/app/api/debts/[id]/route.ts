import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  computeDebtStatus,
  createOpeningTransaction,
  debtDetailInclude,
  debtListInclude,
  removeOpeningTransaction,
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

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;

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
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;
    const userId = (session.user as { id: string }).id;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;

    const existing = await prisma.debt.findFirst({
      where: { id, companyId },
      include: {
        contact: true,
        payments: { select: { amount: true } },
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
      return NextResponse.json(serializeDebt(debt));
    }

    const title = typeof body.title === 'string' ? body.title.trim() : existing.title;
    const description =
      typeof body.description === 'string' ? body.description.trim() : existing.description;
    const contactId =
      typeof body.contactId === 'string' ? body.contactId : existing.contactId;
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
    const amount =
      body.amount !== undefined ? Number(body.amount) : existing.amount;
    const issueDate = body.issueDate ? new Date(body.issueDate) : existing.issueDate;
    const dueDate =
      body.dueDate === null
        ? null
        : body.dueDate
          ? new Date(body.dueDate)
          : existing.dueDate;

    if (!title || title.length < 2) {
      return NextResponse.json({ error: 'Judul minimal 2 karakter' }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Nominal harus lebih dari 0' }, { status: 400 });
    }
    if (!accountId) {
      return NextResponse.json({ error: 'Rekening wajib dipilih' }, { status: 400 });
    }

    const paid = existing.payments.reduce((s, p) => s + p.amount, 0);
    if (amount + 0.0001 < paid) {
      return NextResponse.json(
        { error: 'Nominal tidak boleh lebih kecil dari total yang sudah dibayar' },
        { status: 400 }
      );
    }

    const contact = await prisma.contact.findFirst({ where: { id: contactId, companyId } });
    if (!contact) {
      return NextResponse.json({ error: 'Kontak tidak valid' }, { status: 400 });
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
    const status = computeDebtStatus(amount, paid, existing.status);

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

      return db.debt.update({
        where: { id },
        data: {
          title,
          description,
          contactId,
          amount,
          issueDate,
          dueDate,
          status,
          accountId,
          openingTransactionId,
        },
        include: debtListInclude,
      });
    });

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
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;

    const existing = await prisma.debt.findFirst({
      where: { id, companyId },
      include: { payments: true },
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
      // Clear FK before deleting opening transaction
      await tx.debt.update({
        where: { id },
        data: { openingTransactionId: null },
      });
      await removeOpeningTransaction(tx, existing.openingTransactionId);
      await tx.debt.delete({ where: { id } });
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/debts/[id]', error);
    return NextResponse.json({ error: 'Gagal menghapus data' }, { status: 500 });
  }
}
