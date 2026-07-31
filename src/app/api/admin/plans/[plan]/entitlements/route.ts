import { NextResponse } from 'next/server';
import { adminAuthErrorBody, requireAdminPermission } from '@/lib/admin';
import { writeAdminAuditLog } from '@/lib/admin-audit';
import {
  serializePlanPresentation,
  validatePlanPresentationInput,
} from '@/lib/plan-presentation';
import { prisma } from '@/lib/prisma';
import {
  describePlanEntitlements,
  planLimitsToDatabaseData,
  serializePlanEntitlement,
  validatePlanEntitlementInput,
} from '@/lib/subscription/plan-entitlements';
import { ALL_PLANS } from '@/lib/subscription/plans';
import type { SubscriptionPlan } from '@/lib/subscription/types';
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
    const plan = rawPlan.toUpperCase() as SubscriptionPlan;
    if (!ALL_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: 'Plan tidak valid', code: 'INVALID_PLAN' },
        { status: 400 }
      );
    }

    const body: unknown = await req.json();
    const entitlementValidation = validatePlanEntitlementInput(body);
    if (!entitlementValidation.ok) {
      return NextResponse.json(
        { error: entitlementValidation.error, code: entitlementValidation.code },
        { status: 400 }
      );
    }
    const limits = entitlementValidation.value;
    const automaticFeatures = describePlanEntitlements(limits);
    const presentationInput =
      body && typeof body === 'object' && !Array.isArray(body)
        ? (body as Record<string, unknown>).presentation
        : null;
    const presentationFields =
      presentationInput &&
      typeof presentationInput === 'object' &&
      !Array.isArray(presentationInput)
        ? presentationInput
        : {};
    const presentationValidation = validatePlanPresentationInput({
      ...presentationFields,
      features: automaticFeatures,
    });
    if (!presentationValidation.ok) {
      return NextResponse.json(
        { error: presentationValidation.error, code: presentationValidation.code },
        { status: 400 }
      );
    }
    const presentationInputValue = presentationValidation.value;
    const data = planLimitsToDatabaseData(limits);

    const saved = await prisma.$transaction(async (tx) => {
      const [previousEntitlement, previousPresentation] = await Promise.all([
        tx.planEntitlementConfig.findUnique({ where: { plan } }),
        tx.planPresentation.findUnique({ where: { plan } }),
      ]);
      if (presentationInputValue.isFeatured) {
        await tx.planPresentation.updateMany({
          where: { plan: { not: plan }, isFeatured: true },
          data: { isFeatured: false, updatedById: auth.userId },
        });
      }
      const entitlement = await tx.planEntitlementConfig.upsert({
        where: { plan },
        update: { ...data, updatedById: auth.userId },
        create: { plan, ...data, updatedById: auth.userId },
      });
      const presentation = await tx.planPresentation.upsert({
        where: { plan },
        update: {
          displayName: presentationInputValue.displayName,
          tagline: presentationInputValue.tagline,
          badge: presentationInputValue.badge,
          isVisible: presentationInputValue.isVisible,
          isFeatured: presentationInputValue.isFeatured,
          sortOrder: presentationInputValue.sortOrder,
          updatedById: auth.userId,
        },
        create: {
          plan,
          displayName: presentationInputValue.displayName,
          tagline: presentationInputValue.tagline,
          badge: presentationInputValue.badge,
          featuresJson: JSON.stringify(automaticFeatures),
          isVisible: presentationInputValue.isVisible,
          isFeatured: presentationInputValue.isFeatured,
          sortOrder: presentationInputValue.sortOrder,
          updatedById: auth.userId,
        },
      });

      await writeAdminAuditLog(tx, auth.actor, {
        action: 'PLAN_CONFIGURATION_UPDATED',
        targetType: 'PLAN_CONFIGURATION',
        targetId: entitlement.id,
        summary: `Memperbarui tampilan, batas penggunaan, dan akses sistem plan ${plan}`,
        changes: {
          before: {
            limits: previousEntitlement
              ? serializePlanEntitlement(previousEntitlement).limits
              : null,
            presentation: previousPresentation
              ? {
                  displayName: previousPresentation.displayName,
                  tagline: previousPresentation.tagline,
                  badge: previousPresentation.badge,
                  isVisible: previousPresentation.isVisible,
                  isFeatured: previousPresentation.isFeatured,
                  sortOrder: previousPresentation.sortOrder,
                }
              : null,
          },
          after: {
            limits,
            presentation: {
              displayName: presentationInputValue.displayName,
              tagline: presentationInputValue.tagline,
              badge: presentationInputValue.badge,
              isVisible: presentationInputValue.isVisible,
              isFeatured: presentationInputValue.isFeatured,
              sortOrder: presentationInputValue.sortOrder,
            },
          },
        },
      });
      return { entitlement, presentation };
    });

    await invalidatePlanConfigurationCaches();
    return NextResponse.json({
      entitlement: serializePlanEntitlement(saved.entitlement),
      presentation: serializePlanPresentation(
        saved.presentation,
        undefined,
        automaticFeatures
      ),
    });
  } catch (error) {
    console.error('PUT /api/admin/plans/[plan]/entitlements', error);
    return NextResponse.json(
      {
        error: 'Gagal menyimpan konfigurasi plan',
        code: 'PLAN_CONFIGURATION_UPDATE_FAILED',
      },
      { status: 500 }
    );
  }
}
