import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { requireCategoryLimit, subscriptionError } from '@/lib/subscription/enforce';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type');

    const whereClause: Prisma.CategoryWhereInput = { companyId };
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
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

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

    await invalidateCompanyData(companyId);
    return NextResponse.json(category, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
