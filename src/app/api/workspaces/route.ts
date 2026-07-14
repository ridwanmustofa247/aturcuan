import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import {
  createAdditionalWorkspace,
  findUserWithMembership,
  type AccountType,
} from '@/lib/bootstrap-company';
import {
  getCompanyOwnershipQuota,
  requireCompanyOwnershipLimit,
  subscriptionError,
} from '@/lib/subscription/enforce';
import { PLAN_LABELS } from '@/lib/subscription/plans';
import { resolveEffectivePlan, getTrialDaysRemaining } from '@/lib/subscription/trial';
import {
  entitlementSeedFromSubscription,
  getOwnerEntitlementSubscription,
  syncOwnerEntitlementToOwnedWorkspaces,
} from '@/lib/subscription/service';
import { prisma } from '@/lib/prisma';
import { siteConfig } from '@/lib/site-config';

async function resolveSessionUserId(email: string) {
  const dbUser = await findUserWithMembership(email);
  return dbUser?.id ?? null;
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = await resolveSessionUserId(session.user.email);
    if (!userId) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    const currentCompanyId = (session.user as { companyId?: string | null }).companyId ?? null;

    const userIdResolved = userId;
    const entitlement = await getOwnerEntitlementSubscription(userIdResolved);
    if (entitlement) {
      const effective = resolveEffectivePlan(entitlement);
      if (effective === 'BUSINESS' || effective === 'PRO') {
        await syncOwnerEntitlementToOwnedWorkspaces(
          userIdResolved,
          entitlementSeedFromSubscription(entitlement),
          { billingCompanyId: entitlement.companyId }
        );
      }
    }

    const [memberships, quota] = await Promise.all([
      prisma.member.findMany({
        where: { userId: userIdResolved },
        include: {
          company: { include: { subscription: true } },
        },
        orderBy: { id: 'asc' },
      }),
      getCompanyOwnershipQuota(userIdResolved),
    ]);

    const workspaces = memberships.map((m) => {
      const sub = m.company.subscription;
      const effectivePlan = sub ? resolveEffectivePlan(sub) : 'FREE';
      return {
        id: m.companyId,
        name: m.company.name,
        logo: m.company.logo || null,
        accountType: m.company.accountType,
        role: m.role,
        plan: effectivePlan,
        planLabel: PLAN_LABELS[effectivePlan],
        isCurrent: m.companyId === currentCompanyId,
        isOwner: m.role === 'OWNER',
      };
    });

    return NextResponse.json({
      workspaces,
      ownedCount: quota.ownedCount,
      maxOwned: quota.maxOwned,
      canCreate: quota.canCreate,
      canUseBusinessAccountType: quota.canUseBusinessAccountType,
      createBlockedReason: quota.canCreate
        ? null
        : quota.maxOwned >= 3
          ? 'contact_admin'
          : 'upgrade_business',
      support: {
        email: siteConfig.email,
        phone: siteConfig.phone,
        whatsapp: siteConfig.whatsapp,
        contactPath: '/contact',
        billingPath: '/billing',
      },
    });
  } catch (error) {
    console.error('GET /api/workspaces', error);
    return NextResponse.json({ error: 'Gagal memuat workspace' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = await resolveSessionUserId(session.user.email);
    if (!userId) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const accountType = body.accountType as AccountType;

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Nama workspace minimal 2 karakter' }, { status: 400 });
    }

    if (accountType !== 'INDIVIDUAL' && accountType !== 'BUSINESS') {
      return NextResponse.json({ error: 'Tipe akun tidak valid' }, { status: 400 });
    }

    const ownershipViolation = await requireCompanyOwnershipLimit(userId);
    if (ownershipViolation) return subscriptionError(ownershipViolation);

    const quota = await getCompanyOwnershipQuota(userId);
    if (accountType === 'BUSINESS' && !quota.canUseBusinessAccountType) {
      return subscriptionError({
        code: 'FEATURE_LOCKED',
        message:
          'Tipe akun bisnis hanya tersedia jika Anda memiliki plan Pro/Business. Buat sebagai Individu atau upgrade dulu.',
        upgradePlan: 'PRO',
      });
    }

    const company = await createAdditionalWorkspace(userId, {
      name,
      accountType,
    });

    const membership = company.members[0];
    const sub = company.subscription;
    const effectivePlan = sub ? resolveEffectivePlan(sub) : 'FREE';

    return NextResponse.json({
      message: 'Workspace berhasil dibuat',
      workspace: {
        id: company.id,
        name: company.name,
        logo: company.logo || null,
        accountType: company.accountType,
        role: membership?.role ?? 'OWNER',
        plan: effectivePlan,
        planLabel: PLAN_LABELS[effectivePlan],
        isCurrent: true,
        isOwner: true,
      },
      session: {
        companyId: company.id,
        companyName: company.name,
        companyLogo: company.logo || null,
        accountType: company.accountType,
        role: membership?.role ?? 'OWNER',
        plan: sub?.plan ?? 'FREE',
        effectivePlan,
        planLabel: PLAN_LABELS[effectivePlan],
        subscriptionStatus: sub?.status ?? 'ACTIVE',
        trialEndsAt: sub?.trialEndsAt?.toISOString() ?? null,
        trialDaysRemaining: sub ? getTrialDaysRemaining(sub) : null,
      },
    });
  } catch (error: unknown) {
    console.error('POST /api/workspaces', error);
    const message = error instanceof Error ? error.message : 'Gagal membuat workspace';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
