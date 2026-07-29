import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { startOfMonth, endOfMonth, parseISO } from 'date-fns';
import { requireAdminPermission } from '@/lib/admin';
import {
  getDebtTransactionIds,
  whereOperatingTransactionStrict,
} from '@/lib/transactions/filters';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission('companies.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id: companyId } = await params;
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true, accountType: true },
    });
    if (!company) {
      return NextResponse.json({ error: 'Workspace tidak ditemukan' }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');
    const search = searchParams.get('search');
    const month = searchParams.get('month');
    const includeDebt = searchParams.get('includeDebt') === '1';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(10, parseInt(searchParams.get('pageSize') || '50', 10) || 50));
    const skip = (page - 1) * pageSize;

    const whereClause: Record<string, unknown> = { companyId };

    if (type === 'INCOME' || type === 'EXPENSE') {
      whereClause.type = type;
    }
    if (search) {
      whereClause.description = { contains: search, mode: 'insensitive' };
    }
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const date = parseISO(`${month}-01`);
      whereClause.date = {
        gte: startOfMonth(date),
        lte: endOfMonth(date),
      };
    }

    const debtTransactionIds = includeDebt ? [] : await getDebtTransactionIds(companyId);
    const where = includeDebt
      ? whereClause
      : whereOperatingTransactionStrict(whereClause, debtTransactionIds);

    const [total, transactions] = await Promise.all([
      prisma.transaction.count({ where }),
      prisma.transaction.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, color: true } },
          account: { select: { id: true, name: true, color: true } },
          allocationCategory: { select: { id: true, name: true, color: true } },
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize,
      }),
    ]);

    const creatorIds = [...new Set(transactions.map((tx) => tx.createdById).filter(Boolean))];
    const creators =
      creatorIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: creatorIds } },
            select: { id: true, name: true },
          })
        : [];
    const creatorMap = new Map(creators.map((u) => [u.id, u.name]));

    return NextResponse.json({
      company,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      transactions: transactions.map((tx) => ({
        id: tx.id,
        date: tx.date,
        description: tx.description,
        amount: tx.amount,
        type: tx.type,
        categoryName: tx.category?.name ?? '—',
        categoryColor: tx.category?.color ?? null,
        accountName: tx.account?.name ?? null,
        allocationName: tx.allocationCategory?.name ?? null,
        createdByName: creatorMap.get(tx.createdById) ?? null,
        createdAt: tx.createdAt,
      })),
    });
  } catch (error) {
    console.error('GET /api/admin/companies/[id]/transactions', error);
    return NextResponse.json({ error: 'Gagal memuat transaksi' }, { status: 500 });
  }
}
