import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { requireCategoryLimit, subscriptionError } from '@/lib/subscription/enforce';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');

    let whereClause: any = { companyId };
    if (type) {
      whereClause.type = type;
    }

    const categories = await prisma.category.findMany({
      where: whereClause,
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
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const body = await req.json();
    const { name, type, icon, color } = body;

    if (!name || !type) {
      return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 });
    }

    const categoryViolation = await requireCategoryLimit(companyId);
    if (categoryViolation) return subscriptionError(categoryViolation);

    const count = await prisma.category.count({
      where: { companyId, type },
    });

    const category = await prisma.category.create({
      data: {
        name,
        type,
        icon: icon || 'Circle',
        color: color || '#64748b',
        sortOrder: count,
        companyId,
      }
    });

    return NextResponse.json(category, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
