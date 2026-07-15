import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ALLOCATION_KIND } from '@/lib/bootstrap-company';

const accountSelect = { id: true, name: true, color: true, type: true };

const includeRelations = {
  account: { select: accountSelect },
};

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const { id } = await params;

    const body = await req.json();
    const { name, color, icon, accountId } = body;

    const existing = await prisma.allocationCategory.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Pos alokasi tidak ditemukan' }, { status: 404 });
    }

    if (existing.kind === ALLOCATION_KIND.UNALLOCATED) {
      return NextResponse.json({ error: 'Kantong sistem tidak bisa diubah' }, { status: 400 });
    }

    if (accountId !== undefined && (accountId === null || accountId === '')) {
      return NextResponse.json({ error: 'Kantong wajib dikaitkan ke rekening' }, { status: 400 });
    }

    let linkedAccountId: string | undefined = undefined;
    if (accountId !== undefined) {
      const account = await prisma.account.findFirst({
        where: { id: accountId, companyId },
      });
      if (!account) {
        return NextResponse.json({ error: 'Rekening tidak valid' }, { status: 400 });
      }
      linkedAccountId = account.id;
    }

    const nextAccountId = linkedAccountId ?? existing.accountId;
    if (!nextAccountId) {
      return NextResponse.json({ error: 'Kantong wajib dikaitkan ke rekening' }, { status: 400 });
    }

    const updated = await prisma.allocationCategory.update({
      where: { id },
      data: {
        ...(name && { name: name.trim() }),
        ...(color && { color }),
        ...(icon && { icon }),
        accountId: nextAccountId,
      },
      include: includeRelations,
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const { id } = await params;

    const existing = await prisma.allocationCategory.findFirst({
      where: { id, companyId },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Pos alokasi tidak ditemukan' }, { status: 404 });
    }

    if (existing.kind === ALLOCATION_KIND.UNALLOCATED) {
      return NextResponse.json({ error: 'Kantong sistem tidak bisa dihapus' }, { status: 400 });
    }

    await prisma.budgetAllocation.deleteMany({
      where: { allocationCategoryId: id, companyId },
    });
    await prisma.allocationCategory.delete({ where: { id } });

    return NextResponse.json({ message: 'Pos alokasi berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
