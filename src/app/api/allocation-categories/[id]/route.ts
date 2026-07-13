import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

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
  excludeAllocationId: string
): Promise<{ ids: string[] } | { error: string }> {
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
      allocationCategoryId: { not: excludeAllocationId },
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

    const body = await req.json();
    const { name, color, icon, accountId, expenseCategoryIds } = body;

    const existing = await prisma.allocationCategory.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Pos alokasi tidak ditemukan' }, { status: 404 });
    }

    let linkedAccountId: string | null | undefined = undefined;
    if (accountId !== undefined) {
      if (accountId === null || accountId === '') {
        linkedAccountId = null;
      } else {
        const account = await prisma.account.findFirst({
          where: { id: accountId, companyId },
        });
        if (!account) {
          return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
        }
        linkedAccountId = account.id;
      }
    }

    let expenseIds: string[] | undefined;
    if (expenseCategoryIds !== undefined) {
      const expenseResult = await resolveExpenseCategoryIds(companyId, expenseCategoryIds, id);
      if ('error' in expenseResult) {
        return NextResponse.json({ error: expenseResult.error }, { status: 400 });
      }
      expenseIds = expenseResult.ids;
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (expenseIds !== undefined) {
        await tx.allocationExpenseCategory.deleteMany({
          where: { allocationCategoryId: id },
        });
        if (expenseIds.length > 0) {
          await tx.allocationExpenseCategory.createMany({
            data: expenseIds.map((categoryId) => ({
              allocationCategoryId: id,
              categoryId,
            })),
          });
        }
      }

      return tx.allocationCategory.update({
        where: { id },
        data: {
          ...(name && { name: name.trim() }),
          ...(color && { color }),
          ...(icon && { icon }),
          ...(linkedAccountId !== undefined ? { accountId: linkedAccountId } : {}),
        },
        include: includeRelations,
      });
    });

    return NextResponse.json(serialize(updated));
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

    const existing = await prisma.allocationCategory.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Pos alokasi tidak ditemukan' }, { status: 404 });
    }

    await prisma.budgetAllocation.deleteMany({
      where: { allocationCategoryId: id, companyId },
    });

    await prisma.allocationCategory.delete({ where: { id } });

    return NextResponse.json({ message: 'Pos alokasi berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
