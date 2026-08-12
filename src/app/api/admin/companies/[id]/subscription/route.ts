import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { adminAuthErrorBody, requireAdminPermission } from '@/lib/admin';
import { nextBillingPeriodEnd } from '@/lib/billing/common';
import { buildTrialEndDate } from '@/lib/subscription/trial';
import type { SubscriptionStatus } from '@/lib/subscription/types';
import {
  entitlementSeedFromSubscription,
  syncOwnerEntitlementToOwnedWorkspaces,
} from '@/lib/subscription/service';
import { invalidateCompanySubscription } from '@/lib/cache/company-view-cache';
import { writeAdminAuditLog } from '@/lib/admin-audit';

const VALID_PLANS = ['FREE', 'BASIC', 'PRO', 'BUSINESS'] as const;
const VALID_STATUSES: SubscriptionStatus[] = [
  'ACTIVE',
  'TRIALING',
  'PAST_DUE',
  'CANCELED',
  'EXPIRED',
];

function parseOptionalDate(
  value: unknown,
  fieldLabel: string
): { ok: true; date: Date | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === '') {
    return { ok: true, date: null };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: `${fieldLabel} tidak valid` };
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return { ok: false, error: `${fieldLabel} tidak valid` };
  }
  return { ok: true, date: parsed };
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission('subscriptions.manage', {
      requireTwoFactor: true,
    });
    if (auth.error) {
      return NextResponse.json(adminAuthErrorBody(auth), { status: auth.status });
    }

    const { id: companyId } = await params;
    const body = await req.json();
    const plan = typeof body.plan === 'string' ? body.plan.toUpperCase() : '';
    const status =
      typeof body.status === 'string' ? (body.status.toUpperCase() as SubscriptionStatus) : 'ACTIVE';
    const resetTrialUsed = Boolean(body.resetTrialUsed);
    const syncOwned = body.syncOwned !== false;
    const clearProvider = Boolean(body.clearProvider);

    if (!VALID_PLANS.includes(plan as (typeof VALID_PLANS)[number])) {
      return NextResponse.json({ error: 'Plan tidak valid' }, { status: 400 });
    }

    if (!VALID_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Status tidak valid' }, { status: 400 });
    }

    const company = await prisma.company.findUnique({ where: { id: companyId } });
    if (!company) {
      return NextResponse.json({ error: 'Company tidak ditemukan' }, { status: 404 });
    }

    const existing = await prisma.subscription.findUnique({ where: { companyId } });

    // --- Period end ---
    let currentPeriodEnd: Date | null = null;
    if (plan === 'FREE' || status === 'EXPIRED') {
      currentPeriodEnd = null;
    } else if (status === 'TRIALING') {
      currentPeriodEnd = null;
    } else if (body.currentPeriodEnd === undefined) {
      // Keep existing period if not sent; otherwise default to +1 month for paid
      currentPeriodEnd =
        existing?.currentPeriodEnd && existing.currentPeriodEnd > new Date()
          ? existing.currentPeriodEnd
          : nextBillingPeriodEnd();
    } else {
      const parsed = parseOptionalDate(body.currentPeriodEnd, 'Tanggal periode');
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      currentPeriodEnd = parsed.date;
      if (!currentPeriodEnd && plan !== 'FREE' && status === 'ACTIVE') {
        currentPeriodEnd = nextBillingPeriodEnd();
      }
    }

    // --- Trial end ---
    let trialEndsAt: Date | null = null;
    if (status === 'TRIALING') {
      if (body.trialEndsAt === undefined || body.trialEndsAt === null || body.trialEndsAt === '') {
        trialEndsAt = buildTrialEndDate();
      } else {
        const parsed = parseOptionalDate(body.trialEndsAt, 'Tanggal trial');
        if (!parsed.ok) {
          return NextResponse.json({ error: parsed.error }, { status: 400 });
        }
        trialEndsAt = parsed.date ?? buildTrialEndDate();
      }
    } else if (body.trialEndsAt === undefined) {
      // Leaving trial: clear unless admin explicitly keeps a date
      trialEndsAt = null;
    } else {
      const parsed = parseOptionalDate(body.trialEndsAt, 'Tanggal trial');
      if (!parsed.ok) {
        return NextResponse.json({ error: parsed.error }, { status: 400 });
      }
      trialEndsAt = parsed.date;
    }

    let trialUsedAt: Date | null | undefined;
    if (resetTrialUsed) {
      trialUsedAt = null;
    } else if (status === 'TRIALING' && !existing?.trialUsedAt) {
      trialUsedAt = new Date();
    }

    const provider = clearProvider
      ? 'manual'
      : existing?.provider && existing.provider !== 'owner_entitlement'
        ? existing.provider
        : 'manual';

    const subscription = await prisma.$transaction(async (tx) => {
      const updated = await tx.subscription.upsert({
        where: { companyId },
        create: {
          companyId,
          plan,
          status,
          currentPeriodEnd,
          trialEndsAt,
          trialUsedAt: status === 'TRIALING' ? (trialUsedAt ?? new Date()) : null,
          provider,
          providerSubId: null,
        },
        update: {
          plan,
          status,
          currentPeriodEnd,
          trialEndsAt,
          ...(trialUsedAt !== undefined ? { trialUsedAt } : {}),
          provider,
          ...(clearProvider ? { providerSubId: null } : {}),
        },
      });
      await writeAdminAuditLog(tx, auth.actor!, {
        action: 'SUBSCRIPTION_UPDATED',
        targetType: 'SUBSCRIPTION',
        targetId: updated.id,
        companyId,
        summary: `Memperbarui langganan ${company.name}`,
        changes: {
          before: existing
            ? {
                plan: existing.plan,
                status: existing.status,
                currentPeriodEnd: existing.currentPeriodEnd,
                trialEndsAt: existing.trialEndsAt,
                trialUsedAt: existing.trialUsedAt,
                provider: existing.provider,
              }
            : null,
          after: {
            plan,
            status,
            currentPeriodEnd,
            trialEndsAt,
            trialUsedAt: updated.trialUsedAt,
            provider,
          },
          syncOwned,
        },
      });
      return updated;
    });

    if (syncOwned && (plan === 'BASIC' || plan === 'BUSINESS' || plan === 'PRO' || plan === 'FREE')) {
      const owner = await prisma.member.findFirst({
        where: { companyId, role: 'OWNER' },
        select: { userId: true },
      });
      if (owner) {
        await syncOwnerEntitlementToOwnedWorkspaces(
          owner.userId,
          entitlementSeedFromSubscription(subscription),
          { billingCompanyId: companyId }
        );
        await prisma.subscription.update({
          where: { companyId },
          data: {
            plan,
            status,
            currentPeriodEnd,
            trialEndsAt,
            ...(trialUsedAt !== undefined ? { trialUsedAt } : {}),
            provider,
            ...(clearProvider ? { providerSubId: null } : {}),
          },
        });
      }
    }

    const refreshed = await prisma.subscription.findUnique({ where: { companyId } });
    await invalidateCompanySubscription([companyId]);
    return NextResponse.json(refreshed);
  } catch (error) {
    console.error('PUT /api/admin/companies/[id]/subscription', error);
    return NextResponse.json({ error: 'Gagal memperbarui subscription' }, { status: 500 });
  }
}
