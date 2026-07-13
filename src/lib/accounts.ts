import { prisma } from '@/lib/prisma';

export async function computeAccountBalances(companyId: string) {
  const accounts = await prisma.account.findMany({
    where: { companyId },
    orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
  });

  const [incomeByAccount, expenseByAccount, transferInByAccount, transferOutByAccount] =
    await Promise.all([
      prisma.transaction.groupBy({
        by: ['accountId'],
        where: { companyId, type: 'INCOME', accountId: { not: null } },
        _sum: { amount: true },
      }),
      prisma.transaction.groupBy({
        by: ['accountId'],
        where: { companyId, type: 'EXPENSE', accountId: { not: null } },
        _sum: { amount: true },
      }),
      prisma.accountTransfer.groupBy({
        by: ['toAccountId'],
        where: { companyId },
        _sum: { amount: true },
      }),
      prisma.accountTransfer.groupBy({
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
    };
  });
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
