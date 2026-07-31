import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { setAllocationGroupMembership } from '@/lib/allocation-groups';
import { getPocketBalances } from '@/lib/allocation-pockets';
import { computeAccountBalances } from '@/lib/accounts';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';

const pocketSelect = {
  id: true,
  name: true,
  color: true,
  sortOrder: true,
  kind: true,
};

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const accountBalances = await computeAccountBalances(companyId);
    const balanceMap = new Map(accountBalances.map((a) => [a.id, a.balance]));

    const [groups, pockets] = await Promise.all([
      prisma.allocationGroup.findMany({
        where: { companyId },
        include: {
          allocationCategories: {
            where: { kind: { not: ALLOCATION_KIND.UNALLOCATED } },
            select: pocketSelect,
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          },
        },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      getPocketBalances(companyId, { accountBalances: balanceMap }),
    ]);

    const balanceById = new Map(pockets.map((p) => [p.id, p.displayBalance]));

    const payload = groups.map((g) => {
      const members = g.allocationCategories.map((c) => ({
        ...c,
        displayBalance: balanceById.get(c.id) ?? 0,
      }));
      const totalBalance = members.reduce((s, c) => s + c.displayBalance, 0);
      return {
        id: g.id,
        name: g.name,
        color: g.color,
        sortOrder: g.sortOrder,
        pockets: members,
        allocationCategoryIds: members.map((c) => c.id),
        totalBalance,
      };
    });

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
    const { companyId } = authResult.auth;

    const body = await req.json();
    const { name, color, allocationCategoryIds } = body;

    if (!name?.trim()) {
      return NextResponse.json({ error: 'Nama grup wajib diisi' }, { status: 400 });
    }

    const memberIds: string[] = Array.isArray(allocationCategoryIds)
      ? allocationCategoryIds.filter((x: unknown): x is string => typeof x === 'string' && !!x)
      : [];

    if (memberIds.length < 1) {
      return NextResponse.json({ error: 'Pilih minimal satu kantong' }, { status: 400 });
    }

    const count = await prisma.allocationGroup.count({ where: { companyId } });

    const group = await prisma.allocationGroup.create({
      data: {
        name: name.trim(),
        color: color || '#64748b',
        sortOrder: count,
        companyId,
      },
    });

    const membership = await setAllocationGroupMembership({
      companyId,
      groupId: group.id,
      allocationCategoryIds: memberIds,
    });
    if (!membership.ok) {
      await prisma.allocationGroup.delete({ where: { id: group.id } });
      return NextResponse.json({ error: membership.error }, { status: 400 });
    }

    const created = await prisma.allocationGroup.findFirst({
      where: { id: group.id, companyId },
      include: {
        allocationCategories: {
          select: pocketSelect,
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        },
      },
    });

    await invalidateCompanyData(companyId);
    return NextResponse.json(
      {
        ...created,
        allocationCategoryIds: created?.allocationCategories.map((c) => c.id) ?? [],
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
