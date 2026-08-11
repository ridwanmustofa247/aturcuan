import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

type AccountDb = Pick<Prisma.TransactionClient, 'account' | 'transaction' | 'accountTransfer'>;

export async function computeAccountBalancesWithDb(db: AccountDb, companyId: string) {
  const accounts = await db.account.findMany({
    where: { companyId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    include: {
      accountGroup: { select: { id: true, name: true, color: true, sortOrder: true } },
    },
  });

  const [incomeByAccount, expenseByAccount, transferInByAccount, transferOutByAccount] =
    await Promise.all([
      db.transaction.groupBy({
        by: ['accountId'],
        where: { companyId, type: 'INCOME', accountId: { not: null } },
        _sum: { amount: true },
      }),
      db.transaction.groupBy({
        by: ['accountId'],
        where: { companyId, type: 'EXPENSE', accountId: { not: null } },
        _sum: { amount: true },
      }),
      db.accountTransfer.groupBy({
        by: ['toAccountId'],
        where: { companyId },
        _sum: { amount: true },
      }),
      db.accountTransfer.groupBy({
        by: ['fromAccountId'],
        where: { companyId },
        _sum: { amount: true },
      }),
    ]);

  const incomeMap = new Map(incomeByAccount.map((r) => [r.accountId, r._sum.amount || 0]));
  const expenseMap = new Map(expenseByAccount.map((r) => [r.accountId, r._sum.amount || 0]));
  const transferInMap = new Map(transferInByAccount.map((r) => [r.toAccountId, r._sum.amount || 0]));
  const transferOutMap = new Map(transferOutByAccount.map((r) => [r.fromAccountId, r._sum.amount || 0]));

  return accounts.map((acc) => {
    const income = incomeMap.get(acc.id) || 0;
    const expense = expenseMap.get(acc.id) || 0;
    const transferIn = transferInMap.get(acc.id) || 0;
    const transferOut = transferOutMap.get(acc.id) || 0;
    const balance = acc.initialBalance + income - expense + transferIn - transferOut;

    return {
      id: acc.id,
      name: acc.name,
      type: acc.type,
      color: acc.color,
      initialBalance: acc.initialBalance,
      sortOrder: acc.sortOrder,
      balance,
      accountGroupId: acc.accountGroupId,
      group: acc.accountGroup
        ? {
            id: acc.accountGroup.id,
            name: acc.accountGroup.name,
            color: acc.accountGroup.color,
            sortOrder: acc.accountGroup.sortOrder,
          }
        : null,
    };
  });
}

export async function computeAccountBalances(companyId: string) {
  return computeAccountBalancesWithDb(prisma, companyId);
}

export function getAccountTypeLabel(type: string) {
  switch (type) {
    case 'CASH':
      return 'Kas';
    case 'BANK':
      return 'Bank';
    case 'EWALLET':
      return 'E-Wallet';
    default:
      return type;
  }
}
