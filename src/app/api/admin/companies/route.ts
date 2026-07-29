import type { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { paginationPayload, parseAdminPagination } from '@/lib/admin-api';
import { prisma } from '@/lib/prisma';
import { PLAN_LABELS, normalizePlan } from '@/lib/subscription/plans';
import { resolveEffectivePlan } from '@/lib/subscription/trial';

const PLANS = ['FREE', 'BASIC', 'PRO', 'BUSINESS'] as const;
const STATUSES = ['ACTIVE', 'TRIALING', 'PAST_DUE', 'CANCELED', 'EXPIRED'] as const;
const ACCOUNT_TYPES = ['BUSINESS', 'INDIVIDUAL'] as const;

export async function GET(req: Request) {
  try {
    const auth = await requireAdminPermission('companies.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const searchParams = new URL(req.url).searchParams;
    const { page, pageSize, skip } = parseAdminPagination(searchParams);
    const search = (searchParams.get('search') || '').trim();
    const plan = (searchParams.get('plan') || '').toUpperCase();
    const status = (searchParams.get('status') || '').toUpperCase();
    const accountType = (searchParams.get('accountType') || '').toUpperCase();

    const conditions: Prisma.CompanyWhereInput[] = [];
    if (search) {
      conditions.push({
        OR: [
              { name: { contains: search, mode: 'insensitive' } },
              {
                members: {
                  some: {
                    role: 'OWNER',
                    user: {
                      OR: [
                        { name: { contains: search, mode: 'insensitive' } },
                        { email: { contains: search, mode: 'insensitive' } },
                      ],
                    },
                  },
                },
              },
        ],
      });
    }
    if (ACCOUNT_TYPES.includes(accountType as (typeof ACCOUNT_TYPES)[number])) {
      conditions.push({ accountType });
    }
    if (PLANS.includes(plan as (typeof PLANS)[number])) {
      conditions.push(
        plan === 'FREE'
          ? { OR: [{ subscription: null }, { subscription: { plan: 'FREE' } }] }
          : { subscription: { plan } }
      );
    }
    if (STATUSES.includes(status as (typeof STATUSES)[number])) {
      conditions.push({ subscription: { status } });
    }
    const where: Prisma.CompanyWhereInput = conditions.length ? { AND: conditions } : {};

    const [companies, total] = await Promise.all([
      prisma.company.findMany({
        where,
        skip,
        take: pageSize,
        include: {
          subscription: true,
          members: {
            include: {
              user: { select: { id: true, name: true, email: true } },
            },
          },
          transactions: {
            select: { date: true },
            orderBy: { date: 'desc' },
            take: 1,
          },
          _count: {
            select: {
              members: true,
              transactions: true,
              accounts: true,
              marketplaceConnections: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.company.count({ where }),
    ]);

    const items = companies.map((company) => {
      const owner = company.members.find((member) => member.role === 'OWNER')?.user ?? null;
      const sub = company.subscription;
      const normalizedPlan = normalizePlan(sub?.plan);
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

      return {
        id: company.id,
        name: company.name,
        accountType: company.accountType,
        createdAt: company.createdAt,
        lastActivityAt: company.transactions[0]?.date || company.createdAt,
        owner,
        memberCount: company._count.members,
        transactionCount: company._count.transactions,
        accountCount: company._count.accounts,
        marketplaceConnectionCount: company._count.marketplaceConnections,
        subscription: sub
          ? {
              id: sub.id,
              plan: sub.plan,
              planLabel: PLAN_LABELS[normalizedPlan],
              status: sub.status,
              effectivePlan,
              effectivePlanLabel: PLAN_LABELS[effectivePlan],
              currentPeriodEnd: sub.currentPeriodEnd,
              trialEndsAt: sub.trialEndsAt,
              trialUsedAt: sub.trialUsedAt,
              provider: sub.provider,
            }
          : {
              id: null,
              plan: 'FREE',
              planLabel: PLAN_LABELS.FREE,
              status: 'ACTIVE',
              effectivePlan: 'FREE' as const,
              effectivePlanLabel: PLAN_LABELS.FREE,
              currentPeriodEnd: null,
              trialEndsAt: null,
              trialUsedAt: null,
              provider: null,
            },
      };
    });

    return NextResponse.json({
      items,
      pagination: paginationPayload(page, pageSize, total),
      filters: {
        plans: PLANS,
        statuses: STATUSES,
        accountTypes: ACCOUNT_TYPES,
      },
    });
  } catch (error) {
    console.error('GET /api/admin/companies', error);
    return NextResponse.json(
      { error: 'Gagal memuat daftar perusahaan', code: 'ADMIN_COMPANIES_FAILED' },
      { status: 500 }
    );
  }
}
