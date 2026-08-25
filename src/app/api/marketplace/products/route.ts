import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { canAccessMarketplacePlatform, requireMarketplaceAccess, shopeeComingSoonResponse } from '@/lib/marketplace/access';
import { prisma } from '@/lib/prisma';
import { recalculateMarketplaceProductCosts } from '@/lib/marketplace/analytics/recalculate';
import { parseMarketplacePlatform } from '@/lib/marketplace/providers';
import { compactMarketplaceThumbnailUrl } from '@/lib/marketplace/thumbnail';
import { invalidateCompanyDependencies } from '@/lib/cache/company-view-cache';

export const maxDuration = 120;

export async function GET(request: Request) {
  const authResult = await requireMarketplaceAccess();
  if (!authResult.ok) return authResult.response;
  const query = new URL(request.url).searchParams;
  const platformValue = query.get('platform');
  const platform = platformValue ? parseMarketplacePlatform(platformValue) : undefined;
  if (platformValue && !platform) {
    return NextResponse.json({ error: 'Platform tidak valid' }, { status: 400 });
  }
  if (!canAccessMarketplacePlatform(authResult.auth, platform)) {
    return shopeeComingSoonResponse();
  }
  const connectionId = query.get('connectionId') || undefined;
  const connectionWhere: Prisma.MarketplaceConnectionWhereInput = {
    ...(connectionId ? { id: connectionId } : {}),
    ...(platform
      ? { platform }
      : !canAccessMarketplacePlatform(authResult.auth, 'SHOPEE')
        ? { platform: { not: 'SHOPEE' } }
        : {}),
  };

  const products = await prisma.marketplaceProduct.findMany({
    where: {
      companyId: authResult.auth.companyId,
      // Older rows may retain platform-native active labels; all new syncs normalize to ACTIVE.
      status: { in: ['ACTIVE', 'ACTIVATE', 'NORMAL', 'ONLINE', 'PUBLISHED'] },
      ...(Object.keys(connectionWhere).length ? { connection: connectionWhere } : {}),
    },
    include: {
      connection: { select: { platform: true, shopName: true } },
      product: { select: { id: true, name: true, sku: true } },
      costs: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
    },
    orderBy: [{ connection: { platform: 'asc' } }, { name: 'asc' }],
  });
  return NextResponse.json({
    products: products.map((product) => ({
      ...product,
      thumbnailUrl: compactMarketplaceThumbnailUrl(product.thumbnailUrl) ?? null,
      currentCost: product.costs[0] ? Number(product.costs[0].unitCost) : null,
      costEffectiveFrom: product.costs[0]?.effectiveFrom ?? null,
      costs: undefined,
    })),
  });
}

export async function PATCH(request: Request) {
  const authResult = await requireMarketplaceAccess({ write: true });
  if (!authResult.ok) return authResult.response;
  const body = (await request.json().catch(() => null)) as {
    marketplaceProductId?: string;
    unitCost?: number;
    effectiveFrom?: string;
    productId?: string | null;
  } | null;
  if (!body?.marketplaceProductId) {
    return NextResponse.json({ error: 'Produk marketplace wajib dipilih' }, { status: 400 });
  }
  const marketplaceProduct = await prisma.marketplaceProduct.findFirst({
    where: { id: body.marketplaceProductId, companyId: authResult.auth.companyId },
    select: { id: true, connection: { select: { platform: true } } },
  });
  if (!marketplaceProduct) {
    return NextResponse.json({ error: 'Produk marketplace tidak ditemukan' }, { status: 404 });
  }
  if (!canAccessMarketplacePlatform(authResult.auth, marketplaceProduct.connection.platform)) {
    return shopeeComingSoonResponse();
  }


  if (body.productId !== undefined && body.productId !== null) {
    const internalProduct = await prisma.product.findFirst({
      where: { id: body.productId, companyId: authResult.auth.companyId },
      select: { id: true },
    });
    if (!internalProduct) {
      return NextResponse.json({ error: 'Produk internal tidak ditemukan' }, { status: 400 });
    }
  }
  if (body.unitCost !== undefined && (!Number.isFinite(body.unitCost) || body.unitCost < 0)) {
    return NextResponse.json({ error: 'HPP harus berupa angka positif' }, { status: 400 });
  }

  await prisma.marketplaceProduct.update({
    where: { id: marketplaceProduct.id },
    data: body.productId !== undefined ? { productId: body.productId } : {},
  });
  if (body.unitCost !== undefined) {
    const effectiveFrom = body.effectiveFrom ? new Date(body.effectiveFrom) : new Date();
    if (Number.isNaN(effectiveFrom.getTime())) {
      return NextResponse.json({ error: 'Tanggal efektif tidak valid' }, { status: 400 });
    }
    effectiveFrom.setUTCHours(0, 0, 0, 0);
    if (body.unitCost === 0) {
      await prisma.marketplaceProductCost.deleteMany({
        where: {
          marketplaceProductId: marketplaceProduct.id,
          effectiveFrom,
        },
      });
    } else {
      await prisma.marketplaceProductCost.upsert({
        where: {
          marketplaceProductId_effectiveFrom: {
            marketplaceProductId: marketplaceProduct.id,
            effectiveFrom,
          },
        },
        create: {
          companyId: authResult.auth.companyId,
          marketplaceProductId: marketplaceProduct.id,
          unitCost: new Prisma.Decimal(body.unitCost),
          effectiveFrom,
        },
        update: { unitCost: new Prisma.Decimal(body.unitCost) },
      });
    }
  }

  // Apply HPP to matching order lines immediately so Pesanan updates without re-sync.
  const recalculated = await recalculateMarketplaceProductCosts({
    companyId: authResult.auth.companyId,
    marketplaceProductId: marketplaceProduct.id,
  });
  await invalidateCompanyDependencies(authResult.auth.companyId, ['marketplace-data']);
  return NextResponse.json({ ok: true, recalculated });
}
