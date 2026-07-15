import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { parseISO, startOfMonth, endOfMonth, subMonths, format } from 'date-fns';
import {
  getDebtTransactionIds,
  whereOperatingTransactionStrict,
} from '@/lib/transactions/filters';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period');
    const type = searchParams.get('type'); // income-statement or cash-flow

    if (!period) {
      return NextResponse.json({ error: 'Period parameter is required' }, { status: 400 });
    }

    const date = parseISO(`${period}-01`);
    const periodStart = startOfMonth(date);
    const periodEnd = endOfMonth(date);
    const debtTransactionIds = await getDebtTransactionIds(companyId);

    // Fetch Income (tanpa utang/piutang)
    const incomeTransactions = await prisma.transaction.findMany({
      where: whereOperatingTransactionStrict(
        {
          companyId,
          type: 'INCOME',
          date: { gte: periodStart, lte: periodEnd },
        },
        debtTransactionIds
      ),
      include: { category: true },
    });

    const incomeMap = new Map();
    incomeTransactions.forEach((tx) => {
      const current = incomeMap.get(tx.categoryId) || { name: tx.category.name, amount: 0 };
      current.amount += tx.amount;
      incomeMap.set(tx.categoryId, current);
    });
    const incomeByCategory = Array.from(incomeMap.values());
    const totalIncome = incomeByCategory.reduce((sum, item) => sum + item.amount, 0);

    // Fetch Expense (tanpa utang/piutang)
    const expenseTransactions = await prisma.transaction.findMany({
      where: whereOperatingTransactionStrict(
        {
          companyId,
          type: 'EXPENSE',
          date: { gte: periodStart, lte: periodEnd },
        },
        debtTransactionIds
      ),
      include: { category: true },
    });

    const expenseMap = new Map();
    expenseTransactions.forEach((tx) => {
      const current = expenseMap.get(tx.categoryId) || { name: tx.category.name, amount: 0 };
      current.amount += tx.amount;
      expenseMap.set(tx.categoryId, current);
    });
    const expenseByCategory = Array.from(expenseMap.values());
    const totalExpense = expenseByCategory.reduce((sum, item) => sum + item.amount, 0);

    // Profit bersih = omzet operasional saja (utang/piutang tidak ikut)
    const profit = totalIncome - totalExpense;

    let monthlyTrend = [];
    if (type === 'cash-flow') {
      for (let i = 5; i >= 0; i--) {
        const monthDate = subMonths(date, i);
        const mStart = startOfMonth(monthDate);
        const mEnd = endOfMonth(monthDate);

        const mInc = await prisma.transaction.aggregate({
          _sum: { amount: true },
          where: whereOperatingTransactionStrict(
            {
              companyId,
              type: 'INCOME',
              date: { gte: mStart, lte: mEnd },
            },
            debtTransactionIds
          ),
        });

        const mExp = await prisma.transaction.aggregate({
          _sum: { amount: true },
          where: whereOperatingTransactionStrict(
            {
              companyId,
              type: 'EXPENSE',
              date: { gte: mStart, lte: mEnd },
            },
            debtTransactionIds
          ),
        });

        monthlyTrend.push({
          month: format(monthDate, 'MMM yy'),
          income: mInc._sum.amount || 0,
          expense: mExp._sum.amount || 0,
        });
      }
    }

    return NextResponse.json({
      incomeByCategory,
      expenseByCategory,
      totalIncome,
      totalExpense,
      profit,
      monthlyTrend,
    });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
