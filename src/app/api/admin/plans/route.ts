import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/admin';
import { prisma } from '@/lib/prisma';
import { ensureInitialPlanPrices, type PaidPlan } from '@/lib/plan-pricing';
import { PLAN_LABELS } from '@/lib/subscription/plans';

const PAID_PLANS: PaidPlan[] = ['BASIC', 'PRO', 'BUSINESS'];

export async function GET() {
  try {
    const auth = await requireSuperAdmin();
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    await ensureInitialPlanPrices();
    const now = new Date();
    const rows = await prisma.planPriceVersion.findMany({
      where: { plan: { in: PAID_PLANS } },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        canceledBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ plan: 'asc' }, { effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });

    const plans = PAID_PLANS.map((plan) => {
      const versions = rows.filter((row) => row.plan === plan);
      const active = versions.find(
        (row) => !row.canceledAt && row.effectiveFrom.getTime() <= now.getTime()
      );
      const scheduled = versions.filter(
        (row) => !row.canceledAt && row.effectiveFrom.getTime() > now.getTime()
      );
      return {
        plan,
        label: PLAN_LABELS[plan],
        active,
        scheduled,
        history: versions,
      };
    });

    return NextResponse.json({
      currency: 'IDR',
      plans,
      storeNotice:
        'Harga Apple App Store dan Google Play dikelola melalui masing-masing store dan tidak diubah dari halaman ini.',
    });
  } catch (error) {
    console.error('GET /api/admin/plans', error);
    return NextResponse.json(
      { error: 'Gagal memuat harga plan', code: 'ADMIN_PLANS_FAILED' },
      { status: 500 }
    );
  }
}
