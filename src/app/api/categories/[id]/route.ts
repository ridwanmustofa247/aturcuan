import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const { id } = await params;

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
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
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

    return NextResponse.json({ message: 'Kategori berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
