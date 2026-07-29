import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { normalizePlan } from '@/lib/subscription/plans';
import { resolveEffectivePlan } from '@/lib/subscription/trial';

const ALLOWED_PERIODS = new Set([7, 30, 90]);

function growth(current: number, previous: number) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function dayKey(value: Date) {
  return value.toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  try {
    const auth = await requireAdminPermission('overview.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const requested = Number(new URL(req.url).searchParams.get('period') || 30);
    const period = ALLOWED_PERIODS.has(requested) ? requested : 30;
    const now = new Date();
    const start = new Date(now);
    start.setUTCDate(start.getUTCDate() - period);
    const previousStart = new Date(start);
    previousStart.setUTCDate(previousStart.getUTCDate() - period);
    const attentionSoon = new Date(now);
    attentionSoon.setUTCDate(attentionSoon.getUTCDate() + 7);
    const marketplaceStale = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      currentUsers,
      previousUsers,
      activeUsers,
      totalCompanies,
      currentCompanies,
      previousCompanies,
      activeCompanies,
      companies,
      trendUsers,
      trendCompanies,
      marketplaceAttention,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: start } } }),
      prisma.user.count({ where: { createdAt: { gte: previousStart, lt: start } } }),
      prisma.user.count({
        where: {
          deviceSessions: {
            some: { revokedAt: null, lastActiveAt: { gte: start } },
          },
        },
      }),
      prisma.company.count(),
      prisma.company.count({ where: { createdAt: { gte: start } } }),
      prisma.company.count({ where: { createdAt: { gte: previousStart, lt: start } } }),
      prisma.company.count({
        where: { transactions: { some: { date: { gte: start } } } },
      }),
      prisma.company.findMany({
        select: { subscription: true },
      }),
      prisma.user.findMany({
        where: { createdAt: { gte: start } },
        select: { createdAt: true },
      }),
      prisma.company.findMany({
        where: { createdAt: { gte: start } },
        select: { createdAt: true },
      }),
      prisma.marketplaceConnection.count({
        where: {
          OR: [
            { status: { not: 'ACTIVE' } },
            { lastSyncError: { not: null } },
            { accessTokenExpiresAt: { lte: attentionSoon } },
            { refreshTokenExpiresAt: { lte: attentionSoon } },
            { lastOrderSyncAt: null },
            { lastOrderSyncAt: { lt: marketplaceStale } },
          ],
        },
      }),
    ]);

    const distribution = { FREE: 0, BASIC: 0, PRO: 0, BUSINESS: 0 };
    let trialsActive = 0;
    let trialsEndingSoon = 0;
    let subscriptionProblems = 0;
    let trialsUsed = 0;
    let trialConversions = 0;
    let canceledOrExpired = 0;

    for (const company of companies) {
      const sub = company.subscription;
      const normalized = normalizePlan(sub?.plan);
      const effective = sub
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
      distribution[effective] += 1;

      if (sub?.trialUsedAt) {
        trialsUsed += 1;
        if (effective !== 'FREE' && sub.status === 'ACTIVE') trialConversions += 1;
      }
      if (sub?.status === 'TRIALING' && sub.trialEndsAt && sub.trialEndsAt > now) {
        trialsActive += 1;
        if (sub.trialEndsAt <= attentionSoon) trialsEndingSoon += 1;
      }
      if (
        sub &&
        (['PAST_DUE', 'CANCELED', 'EXPIRED'].includes(sub.status) ||
          (sub.currentPeriodEnd !== null && sub.currentPeriodEnd < now && normalized !== 'FREE'))
      ) {
        subscriptionProblems += 1;
      }
      if (sub && ['CANCELED', 'EXPIRED'].includes(sub.status)) canceledOrExpired += 1;
    }

    const trendMap = new Map<string, { date: string; users: number; companies: number }>();
    for (let offset = period - 1; offset >= 0; offset -= 1) {
      const date = new Date(now);
      date.setUTCDate(date.getUTCDate() - offset);
      const key = dayKey(date);
      trendMap.set(key, { date: key, users: 0, companies: 0 });
    }
    for (const user of trendUsers) {
      const row = trendMap.get(dayKey(user.createdAt));
      if (row) row.users += 1;
    }
    for (const company of trendCompanies) {
      const row = trendMap.get(dayKey(company.createdAt));
      if (row) row.companies += 1;
    }

    return NextResponse.json({
      period,
      generatedAt: now,
      kpi: {
        users: {
          total: totalUsers,
          new: currentUsers,
          growthPercent: growth(currentUsers, previousUsers),
          active: activeUsers,
        },
        companies: {
          total: totalCompanies,
          new: currentCompanies,
          growthPercent: growth(currentCompanies, previousCompanies),
          active: activeCompanies,
        },
        trials: {
          active: trialsActive,
          endingSoon: trialsEndingSoon,
          used: trialsUsed,
          conversionPercent: trialsUsed ? Math.round((trialConversions / trialsUsed) * 1000) / 10 : 0,
        },
        subscriptions: {
          problematic: subscriptionProblems,
          canceledOrExpired,
        },
      },
      planDistribution: distribution,
      trend: Array.from(trendMap.values()),
      attention: {
        trialEndingSoon: trialsEndingSoon,
        subscriptionProblems,
        marketplaceProblems: marketplaceAttention,
      },
    });
  } catch (error) {
    console.error('GET /api/admin/overview', error);
    return NextResponse.json(
      { error: 'Gagal memuat ringkasan admin', code: 'ADMIN_OVERVIEW_FAILED' },
      { status: 500 }
    );
  }
}
