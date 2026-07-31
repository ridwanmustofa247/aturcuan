import { NextResponse } from 'next/server';
import { adminAuthErrorBody, requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';
import type { PaidPlan } from '@/lib/plan-pricing';
import { invalidatePlanConfigurationCaches } from '@/lib/plan-cache';

const PAID_PLANS: PaidPlan[] = ['BASIC', 'PRO', 'BUSINESS'];

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ plan: string; id: string }> }
) {
  try {
    const auth = await requireAdminPermission('plans.manage', {
      requireTwoFactor: true,
    });
    if (auth.error || !auth.actor) {
      return NextResponse.json(adminAuthErrorBody(auth), { status: auth.status });
    }
    const { plan: rawPlan, id } = await params;
    const plan = rawPlan.toUpperCase() as PaidPlan;
    if (!PAID_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: 'Plan tidak valid', code: 'INVALID_PLAN' },
        { status: 400 }
      );
    }

    const version = await prisma.planPriceVersion.findFirst({ where: { id, plan } });
    if (!version) {
      return NextResponse.json(
        { error: 'Versi harga tidak ditemukan', code: 'PRICE_NOT_FOUND' },
        { status: 404 }
      );
    }
    if (version.canceledAt) {
      return NextResponse.json(
        { error: 'Harga terjadwal sudah dibatalkan', code: 'PRICE_ALREADY_CANCELED' },
        { status: 409 }
      );
    }
    if (version.effectiveFrom <= new Date()) {
      return NextResponse.json(
        {
          error: 'Harga yang sudah aktif bersifat permanen dan tidak dapat dibatalkan',
          code: 'ACTIVE_PRICE_IMMUTABLE',
        },
        { status: 409 }
      );
    }

    const canceledAt = new Date();
    const canceled = await prisma.$transaction(async (tx) => {
      const result = await tx.planPriceVersion.updateMany({
        where: {
          id,
          plan,
          canceledAt: null,
          effectiveFrom: { gt: canceledAt },
        },
        data: { canceledAt, canceledById: auth.userId },
      });
      if (result.count !== 1) {
        throw new Error('PRICE_NO_LONGER_SCHEDULED');
      }
      const updated = await tx.planPriceVersion.findUniqueOrThrow({ where: { id } });
      await writeAdminAuditLog(tx, auth.actor, {
        action: 'PLAN_PRICE_CANCELED',
        targetType: 'PLAN_PRICE',
        targetId: id,
        summary: `Membatalkan harga terjadwal ${plan}`,
        changes: {
          plan,
          monthlyAmount: version.monthlyAmount,
          yearlyAmount: version.yearlyAmount,
          effectiveFrom: version.effectiveFrom.toISOString(),
          canceledAt: canceledAt.toISOString(),
        },
      });
      return updated;
    });

    await invalidatePlanConfigurationCaches();
    return NextResponse.json(canceled);
  } catch (error) {
    console.error('DELETE /api/admin/plans/[plan]/prices/[id]', error);
    const noLongerScheduled =
      error instanceof Error && error.message === 'PRICE_NO_LONGER_SCHEDULED';
    return NextResponse.json(
      {
        error: noLongerScheduled
          ? 'Harga sudah aktif atau telah dibatalkan'
          : 'Gagal membatalkan harga terjadwal',
        code: noLongerScheduled ? 'ACTIVE_PRICE_IMMUTABLE' : 'CANCEL_PRICE_FAILED',
      },
      { status: noLongerScheduled ? 409 : 500 }
    );
  }
}
