import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';
import { requireAllocationCategoryLimit, subscriptionError } from '@/lib/subscription/enforce';

const accountSelect = { id: true, name: true, color: true, type: true };

const includeRelations = {
  account: { select: accountSelect },
};

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const categories = await prisma.allocationCategory.findMany({
      where: { companyId, kind: ALLOCATION_KIND.USER },
      include: includeRelations,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return NextResponse.json(categories);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const body = await req.json();
    const { name, color, icon, accountId } = body;

    if (!name?.trim()) {
      return NextResponse.json({ error: 'Nama pos alokasi wajib diisi' }, { status: 400 });
    }

    if (!accountId) {
      return NextResponse.json({ error: 'Kantong wajib dikaitkan ke rekening' }, { status: 400 });
    }

    const account = await prisma.account.findFirst({
      where: { id: accountId, companyId },
    });
    if (!account) {
      return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
    }

    const allocationViolation = await requireAllocationCategoryLimit(companyId);
    if (allocationViolation) return subscriptionError(allocationViolation);

    const count = await prisma.allocationCategory.count({
      where: { companyId, kind: { not: ALLOCATION_KIND.UNALLOCATED } },
    });

    const category = await prisma.allocationCategory.create({
      data: {
        name: name.trim(),
        color: color || '#64748b',
        icon: icon || 'Circle',
        sortOrder: count,
        kind: ALLOCATION_KIND.USER,
        sharePercent: 100,
        companyId,
        accountId,
      },
      include: includeRelations,
    });

    return NextResponse.json(category, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
