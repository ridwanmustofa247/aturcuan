import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { serializeInvoice } from '@/lib/invoices';
import { prisma } from '@/lib/prisma';
import { getCachedCompanyView } from '@/lib/cache/company-view-cache';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { searchParams } = new URL(req.url);
    const productId = searchParams.get('productId')?.trim() || undefined;
    const rawLimit = Number(searchParams.get('limit') || 50);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.floor(rawLimit), 1), 200)
      : 50;

    if (productId) {
      const product = await prisma.product.findFirst({
        where: { id: productId, companyId },
        select: { id: true },
      });
      if (!product) {
        return NextResponse.json({ error: 'Produk tidak ditemukan' }, { status: 404 });
      }
    }

    const payload = await getCachedCompanyView(
      {
        companyId,
        resource: 'inventory-movements',
        params: { productId, limit },
        dependencies: ['inventory-data'],
      },
      async () => {
        const movements = await prisma.stockMovement.findMany({
          where: {
            companyId,
            ...(productId ? { productId } : {}),
          },
          include: {
            product: { select: { id: true, name: true, sku: true, unit: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
        });
        return { movements: serializeInvoice(movements) };
      }
    );

    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/inventory/movements', error);
    return NextResponse.json({ error: 'Gagal memuat riwayat stok' }, { status: 500 });
  }
}
