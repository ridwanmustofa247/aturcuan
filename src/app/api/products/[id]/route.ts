import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { parseOptionalStockFields } from '@/lib/inventory';
import {
  isPrismaUniqueConflict,
  money,
  nonNegativeDecimal,
  serializeInvoice,
} from '@/lib/invoices';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

function parseProductDecimals(unitPriceValue: unknown, taxRateValue: unknown) {
  try {
    const unitPrice = money(nonNegativeDecimal(String(unitPriceValue ?? 0), 'unitPrice'));
    const taxRate = nonNegativeDecimal(String(taxRateValue ?? 0), 'taxRate').toDecimalPlaces(
      4,
      Prisma.Decimal.ROUND_HALF_UP
    );
    if (unitPrice.greaterThan('99999999999999999.99')) {
      return { error: 'Harga satuan terlalu besar' } as const;
    }
    if (taxRate.greaterThan(100)) {
      return { error: 'Pajak harus berada di antara 0–100%' } as const;
    }
    return { unitPrice, taxRate } as const;
  } catch {
    return { error: 'Harga satuan atau pajak tidak valid' } as const;
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;
    const existing = await prisma.product.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Produk tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const sku =
      typeof body.sku === 'string' ? body.sku.trim().toUpperCase() : existing.sku ?? '';
    const name = typeof body.name === 'string' ? body.name.trim() : existing.name;
    const description =
      typeof body.description === 'string'
        ? body.description.trim()
        : existing.description ?? '';
    const unit = typeof body.unit === 'string' ? body.unit.trim() : existing.unit ?? '';
    const isActive = typeof body.isActive === 'boolean' ? body.isActive : existing.isActive;
    const decimals = parseProductDecimals(
      body.unitPrice ?? existing.unitPrice,
      body.taxRate ?? existing.taxRate
    );
    const stock = parseOptionalStockFields(body, {
      trackStock: existing.trackStock,
      stockQty: existing.stockQty,
      lowStockThreshold: existing.lowStockThreshold,
    });

    if (name.length < 2 || name.length > 160) {
      return NextResponse.json(
        { error: 'Nama produk harus terdiri dari 2–160 karakter' },
        { status: 400 }
      );
    }
    if (sku.length > 80 || unit.length > 40 || description.length > 1000) {
      return NextResponse.json({ error: 'Data produk terlalu panjang' }, { status: 400 });
    }
    if ('error' in decimals) {
      return NextResponse.json({ error: decimals.error }, { status: 400 });
    }
    if ('error' in stock) {
      return NextResponse.json({ error: stock.error }, { status: 400 });
    }
    if (sku) {
      const duplicate = await prisma.product.findFirst({
        where: {
          companyId,
          id: { not: id },
          sku: { equals: sku, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: 'Produk dengan SKU tersebut sudah ada' },
          { status: 409 }
        );
      }
    }

    const product = await prisma.product.update({
      where: { id },
      data: {
        sku: sku || null,
        name,
        description: description || null,
        unit: unit || null,
        unitPrice: decimals.unitPrice,
        taxRate: decimals.taxRate,
        isActive,
        trackStock: stock.trackStock,
        ...(body.stockQty !== undefined && body.stockQty !== null && body.stockQty !== ''
          ? { stockQty: stock.stockQty }
          : {}),
        lowStockThreshold: stock.trackStock ? stock.lowStockThreshold : null,
      },
    });
    await invalidateCompanyDependencies(companyId, ['inventory-data']);
    return NextResponse.json(serializeInvoice(product));
  } catch (error) {
    if (isPrismaUniqueConflict(error)) {
      return NextResponse.json(
        { error: 'Produk dengan SKU tersebut sudah ada' },
        { status: 409 }
      );
    }
    console.error('PUT /api/products/[id]', error);
    return NextResponse.json({ error: 'Gagal memperbarui produk' }, { status: 500 });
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
    const existing = await prisma.product.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Produk tidak ditemukan' }, { status: 404 });
    }
    if (!existing.isActive) {
      return NextResponse.json({
        product: serializeInvoice(existing),
        softDeleted: true,
        message: 'Produk sudah nonaktif',
      });
    }

    const product = await prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
    await invalidateCompanyDependencies(companyId, ['inventory-data']);
    return NextResponse.json({
      product: serializeInvoice(product),
      softDeleted: true,
      message: 'Produk dinonaktifkan agar riwayat invoice tetap aman',
    });
  } catch (error) {
    console.error('DELETE /api/products/[id]', error);
    return NextResponse.json({ error: 'Gagal menonaktifkan produk' }, { status: 500 });
  }
}
