import { prisma } from '@/lib/prisma';

/** Replace membership for a group. Each account can belong to at most one group. */
export async function setGroupMembership(params: {
  companyId: string;
  groupId: string;
  accountIds: string[];
}) {
  const uniqueIds = [...new Set(params.accountIds.filter(Boolean))];

  if (uniqueIds.length > 0) {
    const accounts = await prisma.account.findMany({
      where: { companyId: params.companyId, id: { in: uniqueIds } },
      select: { id: true },
    });
    if (accounts.length !== uniqueIds.length) {
      return { ok: false as const, error: 'Satu atau lebih rekening tidak valid' };
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.account.updateMany({
      where: { companyId: params.companyId, accountGroupId: params.groupId },
      data: { accountGroupId: null },
    });

    if (uniqueIds.length > 0) {
      await tx.account.updateMany({
        where: { companyId: params.companyId, id: { in: uniqueIds } },
        data: { accountGroupId: params.groupId },
      });
    }
  });

  return { ok: true as const };
}
