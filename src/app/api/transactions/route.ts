import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { syncLedgerForTransaction } from '@/lib/allocation-pockets';
import { requireTransactionQuota, subscriptionError } from '@/lib/subscription/enforce';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const categoryId = searchParams.get('categoryId');
    const search = searchParams.get('search');
    const month = searchParams.get('month'); // YYYY-MM

    let whereClause: any = { companyId };

    if (type) whereClause.type = type;
    if (categoryId) whereClause.categoryId = categoryId;
    if (search) {
      whereClause.description = { contains: search };
    }
    if (month) {
      const date = parseISO(`${month}-01`);
      whereClause.date = {
        gte: startOfMonth(date),
        lte: endOfMonth(date),
      };
    }

    const transactions = await prisma.transaction.findMany({
      where: whereClause,
      include: { category: true, account: true },
      orderBy: { date: 'desc' },
    });

    return NextResponse.json({ transactions });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const userId = (session.user as any).id;

    const quotaViolation = await requireTransactionQuota(companyId);
    if (quotaViolation) return subscriptionError(quotaViolation);

    const body = await req.json();
    const { date, amount, description, type, categoryId, accountId } = body;

    if (!date || !amount || !description || !type || !categoryId || !accountId) {
      return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 });
    }

    const account = await prisma.account.findFirst({
      where: { id: accountId, companyId },
    });

    if (!account) {
      return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
    }

    const transaction = await prisma.$transaction(async (db) => {
      const created = await db.transaction.create({
        data: {
          date: new Date(date),
          amount: parseFloat(amount),
          description,
          type,
          categoryId,
          accountId,
          companyId,
          createdById: userId,
        },
        include: { category: true, account: true },
      });

      await syncLedgerForTransaction(db, created);
      return created;
    });

    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
