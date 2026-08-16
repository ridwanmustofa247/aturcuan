import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';
import { isMonthlyTargetTableMissing } from '@/lib/monthly-targets';

const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function parseTargetAmount(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export async function PUT(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Data target tidak valid' }, { status: 400 });
    }

    const period = typeof body.period === 'string' ? body.period : '';
    const incomeTarget = parseTargetAmount(body.incomeTarget);
    const expenseLimit = parseTargetAmount(body.expenseLimit);
    const profitTarget = parseTargetAmount(body.profitTarget);

    if (!PERIOD_PATTERN.test(period)) {
      return NextResponse.json({ error: 'Periode target tidak valid' }, { status: 400 });
    }

    if (incomeTarget === null || expenseLimit === null || profitTarget === null) {
      return NextResponse.json(
        { error: 'Nilai target harus berupa angka nol atau lebih' },
        { status: 400 },
      );
    }

    const { companyId } = authResult.auth;
    const target = await prisma.monthlyTarget.upsert({
      where: { companyId_period: { companyId, period } },
      update: { incomeTarget, expenseLimit, profitTarget },
      create: { companyId, period, incomeTarget, expenseLimit, profitTarget },
      select: {
        period: true,
        incomeTarget: true,
        expenseLimit: true,
        profitTarget: true,
      },
    });

    await invalidateCompanyData(companyId);
    return NextResponse.json(target);
  } catch (error) {
    if (isMonthlyTargetTableMissing(error)) {
      return NextResponse.json(
        {
          error: 'Target Bulanan belum siap. Jalankan migrasi database terlebih dahulu.',
        },
        { status: 503 },
      );
    }
    console.error('Monthly target API error:', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan Target Bulanan' },
      { status: 500 },
    );
  }
}
