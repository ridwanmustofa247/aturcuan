import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { requireCompanyAccess } from '@/lib/api-auth';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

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
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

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
