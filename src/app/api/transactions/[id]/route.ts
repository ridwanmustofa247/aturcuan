import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { removeLedgerForTransaction, syncLedgerForTransaction } from '@/lib/allocation-pockets';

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
    const { date, amount, description, categoryId, accountId, type } = body;

    if (accountId) {
      const account = await prisma.account.findFirst({
        where: { id: accountId, companyId },
      });
      if (!account) {
        return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
      }
    }

    const existing = await prisma.transaction.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Transaksi tidak ditemukan' }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (db) => {
      const row = await db.transaction.update({
        where: { id },
        data: {
          date: new Date(date),
          amount: parseFloat(amount),
          description,
          categoryId,
          ...(accountId && { accountId }),
          ...(type && { type }),
        },
        include: { category: true, account: true },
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
