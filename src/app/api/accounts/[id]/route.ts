import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const { id } = await params;

    const existing = await prisma.account.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Rekening tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const { name, type, initialBalance, color } = body;

    const updated = await prisma.account.update({
      where: { id },
      data: {
        ...(name && { name: name.trim() }),
        ...(type && { type }),
        ...(initialBalance !== undefined && { initialBalance: parseFloat(initialBalance) }),
        ...(color && { color }),
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const { id } = await params;

    const existing = await prisma.account.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Rekening tidak ditemukan' }, { status: 404 });
    }

    const [txCount, transferCount, pocketCount] = await Promise.all([
      prisma.transaction.count({ where: { accountId: id, companyId } }),
      prisma.accountTransfer.count({
        where: {
          companyId,
          OR: [{ fromAccountId: id }, { toAccountId: id }],
        },
      }),
      prisma.allocationCategory.count({
        where: { accountId: id, companyId, kind: 'USER' },
      }),
    ]);

    if (txCount > 0 || transferCount > 0) {
      return NextResponse.json(
        { error: 'Rekening tidak bisa dihapus karena masih memiliki transaksi atau transfer' },
        { status: 400 }
      );
    }

    if (pocketCount > 0) {
      return NextResponse.json(
        { error: 'Lepas tautan kantong dari rekening ini terlebih dahulu sebelum menghapus' },
        { status: 400 }
      );
    }

    await prisma.account.delete({ where: { id } });
    return NextResponse.json({ message: 'Rekening berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
