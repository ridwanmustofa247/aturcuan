import { NextResponse } from 'next/server';
import { adminAuthErrorBody, requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import {
  PRESENTATION_PLANS,
  serializePlanPresentation,
  type PlanPresentationPlan,
  validatePlanPresentationInput,
} from '@/lib/plan-presentation';
import { prisma } from '@/lib/prisma';
import {
  describePlanEntitlements,
  getPlanEntitlement,
} from '@/lib/subscription/plan-entitlements';
import { invalidatePlanConfigurationCaches } from '@/lib/plan-cache';

export async function PUT(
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
    const plan = rawPlan.toUpperCase() as PlanPresentationPlan;
    if (!PRESENTATION_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: 'Plan tidak valid', code: 'INVALID_PLAN' },
        { status: 400 }
      );
    }

    const validation = validatePlanPresentationInput(await req.json());
    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error, code: validation.code },
        { status: 400 }
      );
    }
    const next = validation.value;

    const saved = await prisma.$transaction(async (tx) => {
      const previous = await tx.planPresentation.findUnique({ where: { plan } });
      if (next.isFeatured) {
        await tx.planPresentation.updateMany({
          where: { plan: { not: plan }, isFeatured: true },
          data: { isFeatured: false, updatedById: auth.userId },
        });
      }
      const presentation = await tx.planPresentation.upsert({
        where: { plan },
        update: {
          displayName: next.displayName,
          tagline: next.tagline,
          badge: next.badge,
          isVisible: next.isVisible,
          isFeatured: next.isFeatured,
          sortOrder: next.sortOrder,
          updatedById: auth.userId,
        },
        create: {
          plan,
          displayName: next.displayName,
          tagline: next.tagline,
          badge: next.badge,
          featuresJson: '[]',
          isVisible: next.isVisible,
          isFeatured: next.isFeatured,
          sortOrder: next.sortOrder,
          updatedById: auth.userId,
        },
      });

      await writeAdminAuditLog(tx, auth.actor, {
        action: 'PLAN_PRESENTATION_UPDATED',
        targetType: 'PLAN_PRESENTATION',
        targetId: presentation.id,
        summary: `Memperbarui tampilan plan ${plan}`,
        changes: {
          before: previous
            ? {
                displayName: previous.displayName,
                tagline: previous.tagline,
                badge: previous.badge,
                isVisible: previous.isVisible,
                isFeatured: previous.isFeatured,
                sortOrder: previous.sortOrder,
              }
            : null,
          after: {
            displayName: next.displayName,
            tagline: next.tagline,
            badge: next.badge,
            isVisible: next.isVisible,
            isFeatured: next.isFeatured,
            sortOrder: next.sortOrder,
          },
        },
      });
      return presentation;
    });

    const entitlement = await getPlanEntitlement(plan);
    await invalidatePlanConfigurationCaches();
    return NextResponse.json(
      serializePlanPresentation(
        saved,
        undefined,
        describePlanEntitlements(entitlement.limits)
      )
    );
  } catch (error) {
    console.error('PUT /api/admin/plans/[plan]/presentation', error);
    return NextResponse.json(
      { error: 'Gagal menyimpan tampilan plan', code: 'PLAN_PRESENTATION_UPDATE_FAILED' },
      { status: 500 }
    );
  }
}
