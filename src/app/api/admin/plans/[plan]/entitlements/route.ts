import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import { prisma } from '@/lib/prisma';
import {
  planLimitsToDatabaseData,
  serializePlanEntitlement,
  validatePlanEntitlementInput,
} from '@/lib/subscription/plan-entitlements';
import { ALL_PLANS } from '@/lib/subscription/plans';
import type { SubscriptionPlan } from '@/lib/subscription/types';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ plan: string }> }
) {
  try {
    const auth = await requireAdminPermission('plans.manage', {
      requireTwoFactor: true,
    });
    if (auth.error || !auth.actor) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { plan: rawPlan } = await params;
    const plan = rawPlan.toUpperCase() as SubscriptionPlan;
    if (!ALL_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: 'Plan tidak valid', code: 'INVALID_PLAN' },
        { status: 400 }
      );
    }

    const validation = validatePlanEntitlementInput(await req.json());
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error, code: validation.code },
        { status: 400 }
      );
    }
    const limits = validation.value;
    const data = planLimitsToDatabaseData(limits);

    const saved = await prisma.$transaction(async (tx) => {
      const previous = await tx.planEntitlementConfig.findUnique({ where: { plan } });
      const entitlement = await tx.planEntitlementConfig.upsert({
        where: { plan },
        update: { ...data, updatedById: auth.userId },
        create: { plan, ...data, updatedById: auth.userId },
      });

      await writeAdminAuditLog(tx, auth.actor, {
        action: 'PLAN_ENTITLEMENTS_UPDATED',
        targetType: 'PLAN_ENTITLEMENT',
        targetId: entitlement.id,
        summary: `Memperbarui batas penggunaan dan akses sistem plan ${plan}`,
        changes: {
          before: previous ? serializePlanEntitlement(previous).limits : null,
          after: limits,
        },
      });
      return entitlement;
    });

    return NextResponse.json(serializePlanEntitlement(saved));
  } catch (error) {
    console.error('PUT /api/admin/plans/[plan]/entitlements', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan batas dan akses plan', code: 'PLAN_ENTITLEMENTS_UPDATE_FAILED' },
      { status: 500 }
    );
  }
}
