import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { requireAllocationCategoryLimit, subscriptionError } from '@/lib/subscription/enforce';

const accountSelect = { id: true, name: true, color: true, type: true };
const expenseCategorySelect = { id: true, name: true, color: true, type: true };

const includeRelations = {
  account: { select: accountSelect },
  expenseLinks: {
    include: { category: { select: expenseCategorySelect } },
  },
};

async function resolveExpenseCategoryIds(
  companyId: string,
  expenseCategoryIds: unknown,
  excludeAllocationId?: string
): Promise<{ ids: string[] } | { error: string }> {
  if (expenseCategoryIds === undefined) {
    return { ids: [] };
  }
  if (!Array.isArray(expenseCategoryIds)) {
    return { error: 'expenseCategoryIds harus berupa array' };
  }

  const uniqueIds = [...new Set(expenseCategoryIds.filter((id): id is string => typeof id === 'string' && !!id))];
  if (uniqueIds.length === 0) {
    return { ids: [] };
  }

  const categories = await prisma.category.findMany({
    where: { companyId, id: { in: uniqueIds }, type: 'EXPENSE' },
    select: { id: true },
  });

  if (categories.length !== uniqueIds.length) {
    return { error: 'Satu atau lebih kategori pengeluaran tidak valid' };
  }

  const conflict = await prisma.allocationExpenseCategory.findFirst({
    where: {
      categoryId: { in: uniqueIds },
      ...(excludeAllocationId ? { allocationCategoryId: { not: excludeAllocationId } } : {}),
    },
    include: {
      category: { select: { name: true } },
      allocationCategory: { select: { name: true } },
    },
  });

  if (conflict) {
    return {
      error: `Kategori "${conflict.category.name}" sudah tertaut ke pos "${conflict.allocationCategory.name}"`,
    };
  }

  return { ids: uniqueIds };
}

function serialize(category: {
  expenseLinks?: { category: { id: string; name: string; color: string | null; type: string } }[];
  [key: string]: unknown;
}) {
  const { expenseLinks = [], ...rest } = category;
  return {
    ...rest,
    expenseCategories: expenseLinks.map((l) => l.category),
    expenseCategoryIds: expenseLinks.map((l) => l.category.id),
  };
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const categories = await prisma.allocationCategory.findMany({
      where: { companyId },
      include: includeRelations,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return NextResponse.json(categories.map(serialize));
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

    const body = await req.json();
    const { name, color, icon, accountId, expenseCategoryIds } = body;

    if (!name?.trim()) {
      return NextResponse.json({ error: 'Nama pos alokasi wajib diisi' }, { status: 400 });
    }

    let linkedAccountId: string | null = null;
    if (accountId) {
      const account = await prisma.account.findFirst({
        where: { id: accountId, companyId },
      });
      if (!account) {
        return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
      }
      linkedAccountId = account.id;
    }

    const expenseResult = await resolveExpenseCategoryIds(companyId, expenseCategoryIds ?? []);
    if ('error' in expenseResult) {
      return NextResponse.json({ error: expenseResult.error }, { status: 400 });
    }

    const allocationViolation = await requireAllocationCategoryLimit(companyId);
    if (allocationViolation) return subscriptionError(allocationViolation);

    const count = await prisma.allocationCategory.count({ where: { companyId } });

    const category = await prisma.allocationCategory.create({
      data: {
        name: name.trim(),
        color: color || '#64748b',
        icon: icon || 'Circle',
        sortOrder: count,
        companyId,
        accountId: linkedAccountId,
        expenseLinks: {
          create: expenseResult.ids.map((categoryId) => ({ categoryId })),
        },
      },
      include: includeRelations,
    });

    return NextResponse.json(serialize(category), { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
