import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { createTransaction } from '@/lib/transactions/create';
import {
  getDebtTransactionIds,
  whereOperatingTransactionStrict,
} from '@/lib/transactions/filters';
import { subscriptionError } from '@/lib/subscription/enforce';
import { requireCompanyAccess } from '@/lib/api-auth';
import { getCachedCompanyView } from '@/lib/cache/company-view-cache';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const categoryId = searchParams.get('categoryId');
    const search = searchParams.get('search');
    const month = searchParams.get('month'); // YYYY-MM

    const whereClause: Record<string, unknown> = { companyId };
    whereClause.transferAdminFeeForId = null;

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

    const payload = await getCachedCompanyView(
      {
        companyId,
        resource: 'transactions',
        params: { type, categoryId, search, month },
      },
      async () => {
        const debtTransactionIds = await getDebtTransactionIds(companyId);
        const transactions = await prisma.transaction.findMany({
          where: whereOperatingTransactionStrict(whereClause, debtTransactionIds),
          include: {
            category: true,
            account: true,
            allocationCategory: { select: { id: true, name: true, color: true } },
            incomeAllocationPlan: { select: { mode: true } },
          },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        });
        return { transactions };
      }
    );

    return NextResponse.json(payload);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const body = await req.json();
    const {
      date,
      amount,
      description,
      type,
      categoryId,
      accountId,
      allocationCategoryId,
      allocateIncome,
    } = body;

    if (allocateIncome !== undefined && typeof allocateIncome !== 'boolean') {
      return NextResponse.json({ error: 'Pilihan alokasi pemasukan tidak valid' }, { status: 400 });
    }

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
      allocateIncome: type === 'INCOME' ? allocateIncome !== false : undefined,
      requireExpensePocket: true,
    });

    if (!result.ok) {
      if (result.violation) return subscriptionError(result.violation);
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'CREATE',
      resourceType: 'TRANSACTION',
      resourceId: result.transaction.id,
      title: result.transaction.type === 'INCOME' ? 'Pemasukan dicatat' : 'Pengeluaran dicatat',
      description: result.transaction.description,
      amount: result.transaction.type === 'INCOME' ? result.transaction.amount : -result.transaction.amount,
      metadata: {
        type: result.transaction.type,
        ...(result.transaction.type === 'INCOME'
          ? { allocateIncome: result.transaction.incomeAllocationPlan?.mode !== 'NONE' }
          : {}),
      },
    });

    return NextResponse.json(result.transaction, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
