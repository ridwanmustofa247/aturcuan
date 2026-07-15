import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { createTransaction } from '@/lib/transactions/create';
import {
  getDebtTransactionIds,
  whereOperatingTransactionStrict,
} from '@/lib/transactions/filters';
import { subscriptionError } from '@/lib/subscription/enforce';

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

    let whereClause: Record<string, unknown> = { companyId };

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

    const debtTransactionIds = await getDebtTransactionIds(companyId);

    const transactions = await prisma.transaction.findMany({
      where: whereOperatingTransactionStrict(whereClause, debtTransactionIds),
      include: {
        category: true,
        account: true,
        allocationCategory: { select: { id: true, name: true, color: true } },
      },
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

    const body = await req.json();
    const { date, amount, description, type, categoryId, accountId, allocationCategoryId } = body;

    const result = await createTransaction({
      companyId,
      userId,
      date,
      amount: parseFloat(amount),
      description,
      type,
      categoryId,
      accountId,
      allocationCategoryId: allocationCategoryId || null,
      requireExpensePocket: true,
    });

    if (!result.ok) {
      if (result.violation) return subscriptionError(result.violation);
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.transaction, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
