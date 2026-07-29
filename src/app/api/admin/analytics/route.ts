import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { resolveEffectivePlan } from '@/lib/subscription/trial';

const PERIODS = new Set([30, 90, 365]);

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

export async function GET(req: Request) {
  try {
    const auth = await requireAdminPermission('analytics.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    const requested = Number(new URL(req.url).searchParams.get('period') || 90);
    const period = PERIODS.has(requested) ? requested : 90;
    const now = new Date();
    const start = new Date(now);
    start.setUTCDate(start.getUTCDate() - period);

    const [users, companies] = await Promise.all([
      prisma.user.findMany({
        where: { createdAt: { gte: start } },
        select: { createdAt: true },
      }),
      prisma.company.findMany({
        select: { createdAt: true, subscription: true },
      }),
    ]);

    const buckets = new Map<string, { date: string; users: number; companies: number }>();
    for (let offset = period - 1; offset >= 0; offset -= 1) {
      const date = new Date(now);
      date.setUTCDate(date.getUTCDate() - offset);
      const key = dateKey(date);
      buckets.set(key, { date: key, users: 0, companies: 0 });
    }
    users.forEach((user) => {
      const row = buckets.get(dateKey(user.createdAt));
      if (row) row.users += 1;
    });
    companies.forEach((company) => {
      const row = buckets.get(dateKey(company.createdAt));
      if (row) row.companies += 1;
    });

    const distribution = { FREE: 0, BASIC: 0, PRO: 0, BUSINESS: 0 };
    let trialActive = 0;
    let trialEnded = 0;
    let trialsUsed = 0;
    let converted = 0;
    let canceled = 0;
    let expired = 0;
    for (const company of companies) {
      const sub = company.subscription;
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
        if (sub.status === 'ACTIVE' && effective !== 'FREE') converted += 1;
      }
      if (sub?.status === 'TRIALING' && sub.trialEndsAt && sub.trialEndsAt > now) trialActive += 1;
      if (sub?.trialEndsAt && sub.trialEndsAt <= now) trialEnded += 1;
      if (sub?.status === 'CANCELED') canceled += 1;
      if (sub?.status === 'EXPIRED') expired += 1;
    }

    return NextResponse.json({
      period,
      trend: Array.from(buckets.values()),
      planDistribution: distribution,
      trials: {
        active: trialActive,
        ended: trialEnded,
        used: trialsUsed,
        converted,
        conversionPercent: trialsUsed ? Math.round((converted / trialsUsed) * 1000) / 10 : 0,
      },
      subscriptionSnapshot: { canceled, expired },
      revenue: null,
      revenueNotice:
        'Pendapatan pasti dan MRR tidak ditampilkan karena ledger pembayaran lengkap belum tersedia.',
    });
  } catch (error) {
    console.error('GET /api/admin/analytics', error);
    return NextResponse.json(
      { error: 'Gagal memuat analitik admin', code: 'ADMIN_ANALYTICS_FAILED' },
      { status: 500 }
    );
  }
}
