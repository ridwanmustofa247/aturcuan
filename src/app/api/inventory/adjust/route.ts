import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { adjustStock, isManualStockType } from '@/lib/inventory';
import { serializeInvoice } from '@/lib/invoices';
import { prisma } from '@/lib/prisma';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const body = (await req.json()) as Record<string, unknown>;

    const productId = typeof body.productId === 'string' ? body.productId.trim() : '';
    const type = body.type;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : null;

    if (!productId) {
      return NextResponse.json({ error: 'productId wajib diisi' }, { status: 400 });
    }
    if (!isManualStockType(type)) {
      return NextResponse.json(
        { error: 'type harus IN, OUT, atau ADJUST' },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (db) =>
      adjustStock(db, {
        companyId,
        productId,
        type,
        quantity: body.quantity as string | number,
        note,
        createdById: userId,
      })
    );

    await invalidateCompanyDependencies(companyId, ['inventory-data']);
    return NextResponse.json({
      product: serializeInvoice(result.product),
      movement: result.movement ? serializeInvoice(result.movement) : null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyesuaikan stok';
    const status =
      message === 'Produk tidak ditemukan'
        ? 404
        : message.includes('tidak cukup') ||
            message.includes('tidak valid') ||
            message.includes('negatif')
          ? 400
          : 500;
    if (status === 500) console.error('POST /api/inventory/adjust', error);
    return NextResponse.json({ error: message }, { status });
  }
}
