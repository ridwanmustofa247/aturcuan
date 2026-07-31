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
import {
  getCachedCompanyView,
  invalidateCompanyDependencies,
} from '@/lib/cache/company-view-cache';

function optionalText(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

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

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim();
    const active = searchParams.get('active');
    const trackStock = searchParams.get('trackStock');

    const payload = await getCachedCompanyView(
      {
        companyId,
        resource: 'inventory',
        params: { search, active, trackStock },
        dependencies: ['inventory-data'],
      },
      async () => {
        const products = await prisma.product.findMany({
          where: {
            companyId,
            ...(active === 'true'
              ? { isActive: true }
              : active === 'false'
                ? { isActive: false }
                : {}),
            ...(trackStock === 'true'
              ? { trackStock: true }
              : trackStock === 'false'
                ? { trackStock: false }
                : {}),
            ...(search
              ? {
                  OR: [
                    { sku: { contains: search, mode: 'insensitive' } },
                    { name: { contains: search, mode: 'insensitive' } },
                    { description: { contains: search, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
          orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        });
        return { products: serializeInvoice(products) };
      }
    );

    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/products', error);
    return NextResponse.json({ error: 'Gagal memuat produk' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const body = await req.json();
    const sku = optionalText(body.sku).toUpperCase();
    const name = optionalText(body.name);
    const description = optionalText(body.description);
    const unit = optionalText(body.unit);
    const isActive = body.isActive !== false;
    const decimals = parseProductDecimals(body.unitPrice, body.taxRate);
    const stock = parseOptionalStockFields(body);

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
        where: { companyId, sku: { equals: sku, mode: 'insensitive' } },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: 'Produk dengan SKU tersebut sudah ada' },
          { status: 409 }
        );
      }
    }

    const product = await prisma.product.create({
      data: {
        companyId,
        sku: sku || null,
        name,
        description: description || null,
        unit: unit || null,
        unitPrice: decimals.unitPrice,
        taxRate: decimals.taxRate,
        isActive,
        trackStock: stock.trackStock,
        stockQty: stock.trackStock ? stock.stockQty : 0,
        lowStockThreshold: stock.trackStock ? stock.lowStockThreshold : null,
      },
    });
    await invalidateCompanyDependencies(companyId, ['inventory-data']);
    return NextResponse.json(serializeInvoice(product), { status: 201 });
  } catch (error) {
    if (isPrismaUniqueConflict(error)) {
      return NextResponse.json(
        { error: 'Produk dengan SKU tersebut sudah ada' },
        { status: 409 }
      );
    }
    console.error('POST /api/products', error);
    return NextResponse.json({ error: 'Gagal menambah produk' }, { status: 500 });
  }
}
