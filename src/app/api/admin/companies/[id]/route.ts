import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { PLAN_LABELS, normalizePlan } from '@/lib/subscription/plans';
import { resolveEffectivePlan } from '@/lib/subscription/trial';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAdminPermission('companies.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const { id } = await params;
    const company = await prisma.company.findUnique({
      where: { id },
      include: {
        subscription: true,
        members: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                avatar: true,
                emailVerified: true,
                twoFactorEnabled: true,
              },
            },
          },
          orderBy: [{ role: 'asc' }, { user: { name: 'asc' } }],
        },
        accounts: {
          select: { id: true, name: true, type: true },
          orderBy: { name: 'asc' },
        },
        transactions: {
          select: { id: true, date: true, description: true, type: true, amount: true },
          orderBy: { date: 'desc' },
          take: 10,
        },
        marketplaceConnections: {
          select: {
            id: true,
            platform: true,
            shopName: true,
            externalShopId: true,
            status: true,
            accessTokenExpiresAt: true,
            refreshTokenExpiresAt: true,
            lastOrderSyncAt: true,
            lastFinanceSyncAt: true,
            lastAdsSyncAt: true,
            lastSyncError: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        _count: {
          select: {
            members: true,
            accounts: true,
            transactions: true,
            marketplaceConnections: true,
          },
        },
      },
    });
    if (!company) {
      return NextResponse.json(
        { error: 'Perusahaan tidak ditemukan', code: 'COMPANY_NOT_FOUND' },
        { status: 404 }
      );
    }

    const sub = company.subscription;
    const plan = normalizePlan(sub?.plan);
    const effectivePlan = sub
      ? resolveEffectivePlan({
          id: sub.id,
          companyId: sub.companyId,
          plan: sub.plan,
          status: sub.status,
          currentPeriodEnd: sub.currentPeriodEnd,
          trialEndsAt: sub.trialEndsAt,
          trialUsedAt: sub.trialUsedAt,
          provider: sub.provider,
          providerSubId: sub.providerSubId,
        })
      : 'FREE';
    const owner = company.members.find((member) => member.role === 'OWNER')?.user ?? null;

    return NextResponse.json({
      ...company,
      owner,
      lastActivityAt: company.transactions[0]?.date || company.createdAt,
      subscription: {
        ...(sub || {
          id: null,
          companyId: company.id,
          plan: 'FREE',
          status: 'ACTIVE',
          currentPeriodEnd: null,
          trialEndsAt: null,
          trialUsedAt: null,
          provider: null,
          providerSubId: null,
        }),
        planLabel: PLAN_LABELS[plan],
        effectivePlan,
        effectivePlanLabel: PLAN_LABELS[effectivePlan],
      },
      links: {
        dashboard: `/dashboard?companyId=${company.id}`,
        transactions: `/transactions?companyId=${company.id}`,
      },
    });
  } catch (error) {
    console.error('GET /api/admin/companies/[id]', error);
    return NextResponse.json(
      { error: 'Gagal memuat detail perusahaan', code: 'ADMIN_COMPANY_DETAIL_FAILED' },
      { status: 500 }
    );
  }
}
