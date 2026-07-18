import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;
    const existing = await prisma.customer.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : existing.name;
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : existing.email ?? '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : existing.phone ?? '';
    const address =
      typeof body.address === 'string' ? body.address.trim() : existing.address ?? '';
    const taxId = typeof body.taxId === 'string' ? body.taxId.trim() : existing.taxId ?? '';
    const isActive = typeof body.isActive === 'boolean' ? body.isActive : existing.isActive;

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
              id: { not: id },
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

    const customer = await prisma.customer.update({
      where: { id },
      data: {
        name,
        email: email || null,
        phone: phone || null,
        address: address || null,
        taxId: taxId || null,
        isActive,
      },
    });
    return NextResponse.json(customer);
  } catch (error) {
    console.error('PUT /api/customers/[id]', error);
    return NextResponse.json({ error: 'Gagal memperbarui pelanggan' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;
    const existing = await prisma.customer.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Pelanggan tidak ditemukan' }, { status: 404 });
    }
    if (!existing.isActive) {
      return NextResponse.json({
        customer: existing,
        softDeleted: true,
        message: 'Pelanggan sudah nonaktif',
      });
    }

    const customer = await prisma.customer.update({
      where: { id },
      data: { isActive: false },
    });
    return NextResponse.json({
      customer,
      softDeleted: true,
      message: 'Pelanggan dinonaktifkan agar riwayat invoice tetap aman',
    });
  } catch (error) {
    console.error('DELETE /api/customers/[id]', error);
    return NextResponse.json({ error: 'Gagal menonaktifkan pelanggan' }, { status: 500 });
  }
}
