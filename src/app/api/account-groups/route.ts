import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { setGroupMembership } from '@/lib/account-groups';
import { computeAccountBalances } from '@/lib/accounts';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';

const accountSelect = {
  id: true,
  name: true,
  type: true,
  color: true,
  sortOrder: true,
  initialBalance: true,
};

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const [groups, balances] = await Promise.all([
      prisma.accountGroup.findMany({
        where: { companyId },
        include: { accounts: { select: accountSelect, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      computeAccountBalances(companyId),
    ]);

    const balanceById = new Map(balances.map((a) => [a.id, a.balance]));

    const payload = groups.map((g) => {
      const members = g.accounts.map((a) => ({
        ...a,
        balance: balanceById.get(a.id) ?? 0,
      }));
      const totalBalance = members.reduce((s, a) => s + a.balance, 0);
      return {
        id: g.id,
        name: g.name,
        color: g.color,
        sortOrder: g.sortOrder,
        accounts: members,
        accountIds: members.map((a) => a.id),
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
    const { name, color, accountIds } = body;

    if (!name?.trim()) {
      return NextResponse.json({ error: 'Nama grup wajib diisi' }, { status: 400 });
    }

    const memberIds: string[] = Array.isArray(accountIds)
      ? accountIds.filter((x: unknown): x is string => typeof x === 'string' && !!x)
      : [];

    if (memberIds.length < 1) {
      return NextResponse.json({ error: 'Pilih minimal satu rekening' }, { status: 400 });
    }

    const count = await prisma.accountGroup.count({ where: { companyId } });

    const group = await prisma.accountGroup.create({
      data: {
        name: name.trim(),
        color: color || '#64748b',
        sortOrder: count,
        companyId,
      },
    });

    const membership = await setGroupMembership({
      companyId,
      groupId: group.id,
      accountIds: memberIds,
    });
    if (!membership.ok) {
      await prisma.accountGroup.delete({ where: { id: group.id } });
      return NextResponse.json({ error: membership.error }, { status: 400 });
    }

    const created = await prisma.accountGroup.findFirst({
      where: { id: group.id, companyId },
      include: { accounts: { select: accountSelect, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
    });

    await invalidateCompanyData(companyId);
    return NextResponse.json(
      {
        ...created,
        accountIds: created?.accounts.map((a) => a.id) ?? [],
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
