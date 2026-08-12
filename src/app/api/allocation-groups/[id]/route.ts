import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { setAllocationGroupMembership } from '@/lib/allocation-groups';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';

const pocketSelect = {
  id: true,
  name: true,
  color: true,
  sortOrder: true,
  kind: true,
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

    const existing = await prisma.allocationGroup.findFirst({
      where: { id, companyId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Grup kantong tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const { name, color, allocationCategoryIds } = body;

    if (allocationCategoryIds !== undefined) {
      const memberIds: string[] = Array.isArray(allocationCategoryIds)
        ? allocationCategoryIds.filter((x: unknown): x is string => typeof x === 'string' && !!x)
        : [];
      if (memberIds.length < 1) {
        return NextResponse.json({ error: 'Pilih minimal satu kantong' }, { status: 400 });
      }
      const membership = await setAllocationGroupMembership({
        companyId,
        groupId: id,
        allocationCategoryIds: memberIds,
      });
      if (!membership.ok) {
        return NextResponse.json({ error: membership.error }, { status: 400 });
      }
    }

    const updated = await prisma.allocationGroup.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: String(name).trim() }),
        ...(color !== undefined && { color }),
      },
      include: {
        allocationCategories: {
          select: pocketSelect,
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        },
      },
    });

    await invalidateCompanyData(companyId);
    return NextResponse.json({
      ...updated,
      allocationCategoryIds: updated.allocationCategories.map((c) => c.id),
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

    const existing = await prisma.allocationGroup.findFirst({
      where: { id, companyId },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Grup kantong tidak ditemukan' }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      await tx.allocationCategory.updateMany({
        where: { companyId, allocationGroupId: id },
        data: { allocationGroupId: null },
      });
      await tx.allocationGroup.delete({ where: { id } });
    });

    await invalidateCompanyData(companyId);
    return NextResponse.json({ message: 'Grup kantong berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
