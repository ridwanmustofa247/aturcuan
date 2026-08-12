import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { subscriptionError } from '@/lib/subscription/enforce';
import { requireCategoryWritable } from '@/lib/subscription/resource-lock';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;

    const lockViolation = await requireCategoryWritable(companyId, id);
    if (lockViolation) return subscriptionError(lockViolation);

    const body = await req.json();
    const { name, icon, color } = body;

    const category = await prisma.category.updateMany({
      where: { id, companyId },
      data: {
        name,
        icon,
        color,
      }
    });

    if (category.count === 0) {
      return NextResponse.json({ error: 'Kategori tidak ditemukan' }, { status: 404 });
    }

    const updated = await prisma.category.findUnique({
      where: { id }
    });

    await invalidateCompanyData(companyId);
    return NextResponse.json(updated);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;

    const { id } = await params;

    // Check if category is used
    const inUse = await prisma.transaction.findFirst({
      where: { categoryId: id, companyId }
    });

    if (inUse) {
      return NextResponse.json({ error: 'Kategori sedang digunakan dalam transaksi' }, { status: 400 });
    }

    const category = await prisma.category.deleteMany({
      where: { id, companyId },
    });

    if (category.count === 0) {
      return NextResponse.json({ error: 'Kategori tidak ditemukan' }, { status: 404 });
    }

    await invalidateCompanyData(companyId);
    return NextResponse.json({ message: 'Kategori berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
