import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const contacts = await prisma.contact.findMany({
      where: { companyId },
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { debts: true } },
      },
    });

    return NextResponse.json({ contacts });
  } catch (error) {
    console.error('GET /api/contacts', error);
    return NextResponse.json({ error: 'Gagal memuat kontak' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;

    const featureViolation = await requireFeature(companyId, 'debts');
    if (featureViolation) return subscriptionError(featureViolation);

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Nama kontak minimal 2 karakter' }, { status: 400 });
    }

    const contact = await prisma.contact.create({
      data: {
        companyId,
        name,
        phone: phone || null,
        notes: notes || null,
      },
    });

    return NextResponse.json(contact, { status: 201 });
  } catch (error) {
    console.error('POST /api/contacts', error);
    return NextResponse.json({ error: 'Gagal menambah kontak' }, { status: 500 });
  }
}
