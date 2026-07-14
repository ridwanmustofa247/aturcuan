import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;

    const existing = await prisma.contact.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Kontak tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Nama kontak minimal 2 karakter' }, { status: 400 });
    }

    const contact = await prisma.contact.update({
      where: { id },
      data: {
        name,
        phone: phone || null,
        notes: notes || null,
      },
    });

    return NextResponse.json(contact);
  } catch (error) {
    console.error('PUT /api/contacts/[id]', error);
    return NextResponse.json({ error: 'Gagal memperbarui kontak' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;

    const existing = await prisma.contact.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Kontak tidak ditemukan' }, { status: 404 });
    }

    const openDebts = await prisma.debt.count({
      where: {
        contactId: id,
        companyId,
        status: { in: ['OPEN', 'PARTIAL'] },
      },
    });

    if (openDebts > 0) {
      return NextResponse.json(
        { error: 'Kontak tidak bisa dihapus karena masih punya utang/piutang aktif' },
        { status: 400 }
      );
    }

    await prisma.contact.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/contacts/[id]', error);
    return NextResponse.json({ error: 'Gagal menghapus kontak' }, { status: 500 });
  }
}
