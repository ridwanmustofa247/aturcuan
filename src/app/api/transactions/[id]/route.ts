import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  removeLedgerForTransaction,
  resolveExpenseAllocationCategory,
  syncLedgerForTransaction,
} from '@/lib/allocation-pockets';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const { id } = await params;

    const body = await req.json();
    const { date, amount, description, categoryId, accountId, type, allocationCategoryId } =
      body;

    const existing = await prisma.transaction.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Transaksi tidak ditemukan' }, { status: 404 });
    }

    const nextAccountId = accountId || existing.accountId;
    const nextType = type || existing.type;

    if (nextAccountId) {
      const account = await prisma.account.findFirst({
        where: { id: nextAccountId, companyId },
      });
      if (!account) {
        return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
      }
    }

    let resolvedPocketId: string | null | undefined = undefined;
    if (nextType === 'EXPENSE' && nextAccountId) {
      const pocketResult = await resolveExpenseAllocationCategory(prisma, {
        companyId,
        accountId: nextAccountId,
        allocationCategoryId:
          allocationCategoryId !== undefined
            ? allocationCategoryId
            : existing.allocationCategoryId,
        requireForMulti: true,
      });
      if (!pocketResult.ok) {
        return NextResponse.json({ error: pocketResult.error }, { status: 400 });
      }
      resolvedPocketId = pocketResult.allocationCategoryId;
    } else if (nextType !== 'EXPENSE') {
      resolvedPocketId = null;
    }

    const updated = await prisma.$transaction(async (db) => {
      const row = await db.transaction.update({
        where: { id },
        data: {
          date: new Date(date),
          amount: parseFloat(amount),
          description,
          categoryId,
          ...(nextAccountId && { accountId: nextAccountId }),
          ...(nextType && { type: nextType }),
          ...(resolvedPocketId !== undefined && {
            allocationCategoryId: resolvedPocketId,
          }),
        },
        include: {
          category: true,
          account: true,
          allocationCategory: { select: { id: true, name: true, color: true } },
        },
      });

      await syncLedgerForTransaction(db, row);
      return row;
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const { id } = await params;

    const existing = await prisma.transaction.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Transaksi tidak ditemukan' }, { status: 404 });
    }

    await prisma.$transaction(async (db) => {
      await removeLedgerForTransaction(db, id);
      await db.transaction.delete({ where: { id } });
    });

    return NextResponse.json({ message: 'Transaksi berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
