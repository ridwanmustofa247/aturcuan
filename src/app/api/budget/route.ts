import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { computeAccountBalances } from '@/lib/accounts';
import { findEffectiveAllocationPeriod } from '@/lib/allocation-rules';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';
import { ensureLedgersBackfilled, getPocketBalances, backfillLedgers } from '@/lib/allocation-pockets';
import { ensureAllocationTracking } from '@/lib/allocation-tracking';
import { requireCompanyAccess } from '@/lib/api-auth';
import {
  getCachedCompanyView,
  invalidateCompanyData,
} from '@/lib/cache/company-view-cache';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period');

    if (!period) {
      return NextResponse.json({ error: 'Period parameter is required' }, { status: 400 });
    }

    const payload = await getCachedCompanyView(
      {
        companyId,
        resource: 'budget',
        params: { period },
      },
      async () => {
        await ensureLedgersBackfilled(companyId);

        const effectivePeriod = await findEffectiveAllocationPeriod(
          prisma,
          companyId,
          period
        );

        const [budgets, accountBalances] = await Promise.all([
          prisma.budgetAllocation.findMany({
            where: {
              companyId,
              ...(effectivePeriod ? { period: effectivePeriod } : { period }),
            },
            include: {
              allocationCategory: {
                include: {
                  account: { select: { id: true, name: true, color: true, type: true } },
                },
              },
            },
          }),
          computeAccountBalances(companyId),
        ]);

        const balanceMap = new Map(accountBalances.map((a) => [a.id, a.balance]));
        const pockets = await getPocketBalances(companyId, {
          period,
          accountBalances: balanceMap,
        });
        const pocketById = new Map(pockets.map((p) => [p.id, p]));

        const enriched = budgets.map((b) => {
          const pocket = pocketById.get(b.allocationCategoryId);
          return {
            ...b,
            mode: 'PERCENT',
            percentage: b.percentage || 0,
            pocketBalance: pocket?.balance ?? 0,
            monthIn: pocket?.monthIn ?? 0,
            monthOut: pocket?.monthOut ?? 0,
            accountBalance: pocket?.accountBalance ?? null,
            difference: pocket?.difference ?? null,
          };
        });

        return {
          budgets: enriched,
          pockets,
          accounts: accountBalances,
          effectivePeriod,
          inheritedFromPeriod:
            effectivePeriod && effectivePeriod !== period ? effectivePeriod : null,
        };
      }
    );

    return NextResponse.json(payload);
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
    const { period, allocations } = body;

    if (!period || !Array.isArray(allocations)) {
      return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 });
    }

    // Freeze existing income rules before a percentage edit can rebuild ledgers.
    await ensureAllocationTracking(companyId);

    const categoryIds = allocations
      .map((a: { allocationCategoryId?: string }) => a.allocationCategoryId)
      .filter((id: unknown): id is string => typeof id === 'string' && !!id);

    const categories = await prisma.allocationCategory.findMany({
      where: { companyId, id: { in: categoryIds } },
      select: { id: true, kind: true },
    });
    const kindById = new Map(categories.map((c) => [c.id, c.kind]));

    const userAllocations = allocations.filter(
      (alloc: { allocationCategoryId: string }) =>
        kindById.get(alloc.allocationCategoryId) !== ALLOCATION_KIND.UNALLOCATED
    );

    let totalPercent = 0;
    for (const alloc of userAllocations) {
      const pct = parseFloat(String(alloc.percentage)) || 0;
      if (pct < 0 || pct > 100) {
        return NextResponse.json({ error: 'Persentase harus antara 0–100' }, { status: 400 });
      }
      totalPercent += pct;
    }

    if (totalPercent > 100 + 0.01) {
      return NextResponse.json(
        { error: 'Total persentase kantong melebihi 100%' },
        { status: 400 }
      );
    }

    const results = await prisma.$transaction(
      userAllocations.map((alloc: { allocationCategoryId: string; percentage?: number }) => {
        const percentage = parseFloat(String(alloc.percentage)) || 0;

        return prisma.budgetAllocation.upsert({
          where: {
            allocationCategoryId_companyId_period: {
              allocationCategoryId: alloc.allocationCategoryId,
              companyId,
              period,
            },
          },
          update: { mode: 'PERCENT', percentage, nominalAmount: 0 },
          create: {
            allocationCategoryId: alloc.allocationCategoryId,
            companyId,
            period,
            mode: 'PERCENT',
            percentage,
            nominalAmount: 0,
          },
        });
      })
    );

    await backfillLedgers(companyId, true);

    await invalidateCompanyData(companyId);
    return NextResponse.json(results, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
