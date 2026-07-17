import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { computeAccountBalances } from '@/lib/accounts';
import { requireCompanyAccess } from '@/lib/api-auth';
import { formatCurrency } from '@/lib/utils';
import { subscriptionError } from '@/lib/subscription/enforce';
import { requireAccountsWritable } from '@/lib/subscription/resource-lock';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const transfers = await prisma.accountTransfer.findMany({
      where: { companyId },
      include: {
        fromAccount: { select: { id: true, name: true, color: true } },
        toAccount: { select: { id: true, name: true, color: true } },
      },
      orderBy: { date: 'desc' },
      take: 50,
    });

    return NextResponse.json(transfers);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const body = await req.json();
    const { date, amount, description, fromAccountId, toAccountId } = body;

    if (!date || !amount || !fromAccountId || !toAccountId) {
      return NextResponse.json({ error: 'Data transfer tidak lengkap' }, { status: 400 });
    }

    if (fromAccountId === toAccountId) {
      return NextResponse.json({ error: 'Rekening asal dan tujuan harus berbeda' }, { status: 400 });
    }

    const parsedAmount = parseFloat(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json({ error: 'Jumlah transfer harus lebih dari 0' }, { status: 400 });
    }

    const lockViolation = await requireAccountsWritable(companyId, [fromAccountId, toAccountId]);
    if (lockViolation) return subscriptionError(lockViolation);

    const [fromAccount, toAccount] = await Promise.all([
      prisma.account.findFirst({ where: { id: fromAccountId, companyId } }),
      prisma.account.findFirst({ where: { id: toAccountId, companyId } }),
    ]);

    if (!fromAccount || !toAccount) {
      return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
    }

    const balances = await computeAccountBalances(companyId);
    const fromBalance = balances.find((a) => a.id === fromAccountId)?.balance ?? 0;
    // Bandingkan dalam satuan rupiah bulat
    if (Math.round(parsedAmount) > Math.round(fromBalance)) {
      return NextResponse.json(
        {
          error: `Jumlah transfer melebihi saldo ${fromAccount.name} (${formatCurrency(fromBalance)})`,
        },
        { status: 400 }
      );
    }

    const transfer = await prisma.accountTransfer.create({
      data: {
        date: new Date(date),
        amount: parsedAmount,
        description: description || `Transfer ${fromAccount.name} → ${toAccount.name}`,
        fromAccountId,
        toAccountId,
        companyId,
        createdById: userId,
      },
      include: {
        fromAccount: { select: { id: true, name: true, color: true } },
        toAccount: { select: { id: true, name: true, color: true } },
      },
    });

    return NextResponse.json(transfer, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
