import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { setGroupMembership } from '@/lib/account-groups';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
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

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;

    const existing = await prisma.accountGroup.findFirst({
      where: { id, companyId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Grup tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const { name, color, accountIds } = body;

    if (accountIds !== undefined) {
      const memberIds: string[] = Array.isArray(accountIds)
        ? accountIds.filter((x: unknown): x is string => typeof x === 'string' && !!x)
        : [];
      if (memberIds.length < 1) {
        return NextResponse.json({ error: 'Pilih minimal satu rekening' }, { status: 400 });
      }
      const membership = await setGroupMembership({
        companyId,
        groupId: id,
        accountIds: memberIds,
      });
      if (!membership.ok) {
        return NextResponse.json({ error: membership.error }, { status: 400 });
      }
    }

    const updated = await prisma.accountGroup.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: String(name).trim() }),
        ...(color !== undefined && { color }),
      },
      include: { accounts: { select: accountSelect, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] } },
    });

    await invalidateCompanyData(companyId);
    return NextResponse.json({
      ...updated,
      accountIds: updated.accounts.map((a) => a.id),
    });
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
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;

    const { id } = await params;

    const existing = await prisma.accountGroup.findFirst({
      where: { id, companyId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Grup tidak ditemukan' }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.account.updateMany({
        where: { companyId, accountGroupId: id },
        data: { accountGroupId: null },
      });
      await tx.accountGroup.delete({ where: { id } });
    });

    await invalidateCompanyData(companyId);
    return NextResponse.json({ message: 'Grup berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
