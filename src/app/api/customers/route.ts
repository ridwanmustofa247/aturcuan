import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';

function optionalText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim();
    const active = searchParams.get('active');

    const customers = await prisma.customer.findMany({
      where: {
        companyId,
        ...(active === 'true' ? { isActive: true } : active === 'false' ? { isActive: false } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { taxId: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });

    return NextResponse.json({ customers });
  } catch (error) {
    console.error('GET /api/customers', error);
    return NextResponse.json({ error: 'Gagal memuat pelanggan' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const body = await req.json();
    const name = optionalText(body.name);
    const email = optionalText(body.email).toLowerCase();
    const phone = optionalText(body.phone);
    const address = optionalText(body.address);
    const taxId = optionalText(body.taxId);
    const isActive = body.isActive !== false;

    if (name.length < 2 || name.length > 120) {
      return NextResponse.json(
        { error: 'Nama pelanggan harus terdiri dari 2–120 karakter' },
        { status: 400 }
      );
    }
    if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 191)) {
      return NextResponse.json({ error: 'Email pelanggan tidak valid' }, { status: 400 });
    }
    if (phone.length > 40 || address.length > 500 || taxId.length > 80) {
      return NextResponse.json({ error: 'Data pelanggan terlalu panjang' }, { status: 400 });
    }

    const duplicate =
      email || taxId
        ? await prisma.customer.findFirst({
            where: {
              companyId,
              OR: [
                ...(email ? [{ email: { equals: email, mode: 'insensitive' as const } }] : []),
                ...(taxId ? [{ taxId: { equals: taxId, mode: 'insensitive' as const } }] : []),
              ],
            },
            select: { email: true, taxId: true },
          })
        : null;
    if (duplicate) {
      const field = email && duplicate.email?.toLowerCase() === email ? 'email' : 'NPWP/NIK';
      return NextResponse.json(
        { error: `Pelanggan dengan ${field} tersebut sudah ada` },
        { status: 409 }
      );
    }

    const customer = await prisma.customer.create({
      data: {
        companyId,
        name,
        email: email || null,
        phone: phone || null,
        address: address || null,
        taxId: taxId || null,
        isActive,
      },
    });
    return NextResponse.json(customer, { status: 201 });
  } catch (error) {
    console.error('POST /api/customers', error);
    return NextResponse.json({ error: 'Gagal menambah pelanggan' }, { status: 500 });
  }
}
