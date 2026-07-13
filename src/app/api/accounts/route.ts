import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { computeAccountBalances } from '@/lib/accounts';
import { computeAllocationInsights } from '@/lib/allocation-insights';
import { requireAccountLimit, subscriptionError } from '@/lib/subscription/enforce';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const accounts = await computeAccountBalances(companyId);

    const url = new URL(req.url);
    if (url.searchParams.get('insights') === '1') {
      const insights = await computeAllocationInsights(companyId);
      return NextResponse.json({ accounts, insights });
    }

    return NextResponse.json(accounts);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const body = await req.json();
    const { name, type, initialBalance, color } = body;

    if (!name?.trim() || !type) {
      return NextResponse.json({ error: 'Nama dan tipe rekening wajib diisi' }, { status: 400 });
    }

    const accountViolation = await requireAccountLimit(companyId);
    if (accountViolation) return subscriptionError(accountViolation);

    const count = await prisma.account.count({ where: { companyId } });

    const account = await prisma.account.create({
      data: {
        name: name.trim(),
        type,
        initialBalance: parseFloat(initialBalance) || 0,
        color: color || '#64748b',
        sortOrder: count,
        companyId,
      },
    });

    return NextResponse.json(account, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
