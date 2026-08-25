import 'server-only';
import { NextResponse } from 'next/server';
import type { MarketplacePlatform } from '@prisma/client';
import { requireCompanyAccess, type CompanyAuth, type MemberRole } from '@/lib/api-auth';

export const SHOPEE_COMING_SOON_CODE = 'SHOPEE_COMING_SOON';
export const SHOPEE_COMING_SOON_MESSAGE =
  'Integrasi Shopee sedang dalam pengembangan dan sementara hanya tersedia untuk super admin.';

export function canAccessMarketplacePlatform(
  auth: Pick<CompanyAuth, 'isSuperAdmin'>,
  platform: MarketplacePlatform | string | null | undefined
) {
  return platform !== 'SHOPEE' || auth.isSuperAdmin === true;
}

export function shopeeComingSoonResponse() {
  return NextResponse.json(
    { error: SHOPEE_COMING_SOON_MESSAGE, code: SHOPEE_COMING_SOON_CODE },
    { status: 403 }
  );
}

/** Marketplace tersedia mulai paket Pro. */
export async function requireMarketplaceAccess(
  options: { write?: boolean; roles?: MemberRole[]; platform?: MarketplacePlatform } = {}
) {
  const { platform, ...companyOptions } = options;
  const result = await requireCompanyAccess({ ...companyOptions, feature: 'marketplace' });
  if (!result.ok || canAccessMarketplacePlatform(result.auth, platform)) return result;
  return { ok: false as const, response: shopeeComingSoonResponse() };
}
