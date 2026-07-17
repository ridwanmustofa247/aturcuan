import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { computeAccountBalances } from '@/lib/accounts';
import { computeAllocationInsights } from '@/lib/allocation-insights';
import { requireAccountLimit, subscriptionError } from '@/lib/subscription/enforce';
import { withAccountLockFlags } from '@/lib/subscription/resource-lock';
import { requireCompanyAccess } from '@/lib/api-auth';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const accounts = await withAccountLockFlags(companyId, await computeAccountBalances(companyId));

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
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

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
