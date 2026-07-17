import { prisma } from '@/lib/prisma';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';

/** Replace membership for a kantong group. Each kantong can belong to at most one group. */
export async function setAllocationGroupMembership(params: {
  companyId: string;
  groupId: string;
  allocationCategoryIds: string[];
}) {
  const uniqueIds = [...new Set(params.allocationCategoryIds.filter(Boolean))];

  if (uniqueIds.length > 0) {
    const cats = await prisma.allocationCategory.findMany({
      where: {
        companyId: params.companyId,
        id: { in: uniqueIds },
        kind: { not: ALLOCATION_KIND.UNALLOCATED },
      },
      select: { id: true },
    });
    if (cats.length !== uniqueIds.length) {
      return { ok: false as const, error: 'Satu atau lebih kantong tidak valid' };
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.allocationCategory.updateMany({
      where: { companyId: params.companyId, allocationGroupId: params.groupId },
      data: { allocationGroupId: null },
    });

    if (uniqueIds.length > 0) {
      await tx.allocationCategory.updateMany({
        where: { companyId: params.companyId, id: { in: uniqueIds } },
        data: { allocationGroupId: params.groupId },
      });
    }
  });

  return { ok: true as const };
}
