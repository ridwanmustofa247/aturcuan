import { NextResponse } from 'next/server';
import { adminAuthErrorBody, requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';
import { ensureInitialPlanPrices, type PaidPlan } from '@/lib/plan-pricing';
import { invalidatePlanConfigurationCaches } from '@/lib/plan-cache';

const PAID_PLANS: PaidPlan[] = ['BASIC', 'PRO', 'BUSINESS'];
const MAX_PRICE = 100_000_000;

function validAmount(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) > 0 && Number(value) <= MAX_PRICE;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ plan: string }> }
) {
  try {
    const auth = await requireAdminPermission('plans.manage', {
      requireTwoFactor: true,
    });
    if (auth.error || !auth.actor) {
      return NextResponse.json(adminAuthErrorBody(auth), { status: auth.status });
    }
    const { plan: rawPlan } = await params;
    const plan = rawPlan.toUpperCase() as PaidPlan;
    if (!PAID_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: 'Plan tidak valid', code: 'INVALID_PLAN' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const monthlyAmount = Number(body.monthlyAmount);
    const yearlyAmount = Number(body.yearlyAmount);
    if (!validAmount(monthlyAmount) || !validAmount(yearlyAmount)) {
      return NextResponse.json(
        {
          error: 'Harga bulanan dan tahunan wajib berupa bilangan bulat positif',
          code: 'INVALID_PRICE',
        },
        { status: 400 }
      );
    }

    const now = new Date();
    let effectiveFrom = now;
    if (body.effectiveFrom) {
      effectiveFrom = new Date(body.effectiveFrom);
      if (Number.isNaN(effectiveFrom.getTime())) {
        return NextResponse.json(
          { error: 'Waktu berlaku tidak valid', code: 'INVALID_EFFECTIVE_DATE' },
          { status: 400 }
        );
      }
      if (effectiveFrom.getTime() < now.getTime() - 60_000) {
        return NextResponse.json(
          { error: 'Waktu berlaku tidak boleh berada di masa lalu', code: 'PAST_EFFECTIVE_DATE' },
          { status: 400 }
        );
      }
    }

    const version = await prisma.$transaction(async (tx) => {
      await ensureInitialPlanPrices(tx);
      const created = await tx.planPriceVersion.create({
        data: {
          plan,
          monthlyAmount,
          yearlyAmount,
          effectiveFrom,
          createdById: auth.userId,
        },
      });
      const scheduled = effectiveFrom.getTime() > now.getTime() + 5_000;
      await writeAdminAuditLog(tx, auth.actor, {
        action: scheduled ? 'PLAN_PRICE_SCHEDULED' : 'PLAN_PRICE_ACTIVATED',
        targetType: 'PLAN_PRICE',
        targetId: created.id,
        summary: `${scheduled ? 'Menjadwalkan' : 'Mengaktifkan'} harga ${plan}`,
        changes: {
          plan,
          monthlyAmount,
          yearlyAmount,
          effectiveFrom: effectiveFrom.toISOString(),
        },
      });
      return created;
    });

    await invalidatePlanConfigurationCaches();
    return NextResponse.json(version, { status: 201 });
  } catch (error) {
    console.error('POST /api/admin/plans/[plan]/prices', error);
    const duplicate =
      error instanceof Error && /unique constraint|Unique constraint/i.test(error.message);
    return NextResponse.json(
      {
        error: duplicate
          ? 'Sudah ada versi harga pada waktu berlaku tersebut'
          : 'Gagal membuat versi harga',
        code: duplicate ? 'PRICE_TIME_CONFLICT' : 'CREATE_PRICE_FAILED',
      },
      { status: duplicate ? 409 : 500 }
    );
  }
}
