import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const transfers = await prisma.accountTransfer.findMany({
      where: { companyId },
      include: {
        fromAccount: { select: { id: true, name: true, color: true } },
        toAccount: { select: { id: true, name: true, color: true } },
      },
      orderBy: { date: 'desc' },
      take: 50,
    });

    return NextResponse.json(transfers);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const userId = (session.user as any).id;

    const body = await req.json();
    const { date, amount, description, fromAccountId, toAccountId } = body;

    if (!date || !amount || !fromAccountId || !toAccountId) {
      return NextResponse.json({ error: 'Data transfer tidak lengkap' }, { status: 400 });
    }

    if (fromAccountId === toAccountId) {
      return NextResponse.json({ error: 'Rekening asal dan tujuan harus berbeda' }, { status: 400 });
    }

    const parsedAmount = parseFloat(amount);
    if (parsedAmount <= 0) {
      return NextResponse.json({ error: 'Jumlah transfer harus lebih dari 0' }, { status: 400 });
    }

    const [fromAccount, toAccount] = await Promise.all([
      prisma.account.findFirst({ where: { id: fromAccountId, companyId } }),
      prisma.account.findFirst({ where: { id: toAccountId, companyId } }),
    ]);

    if (!fromAccount || !toAccount) {
      return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
    }

    const transfer = await prisma.accountTransfer.create({
      data: {
        date: new Date(date),
        amount: parsedAmount,
        description: description || `Transfer ${fromAccount.name} → ${toAccount.name}`,
        fromAccountId,
        toAccountId,
        companyId,
        createdById: userId,
      },
      include: {
        fromAccount: { select: { id: true, name: true, color: true } },
        toAccount: { select: { id: true, name: true, color: true } },
      },
    });

    return NextResponse.json(transfer, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
