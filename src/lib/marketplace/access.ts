import 'server-only';
import { NextResponse } from 'next/server';
import type { MarketplacePlatform } from '@prisma/client';
import { requireCompanyAccess, type CompanyAuth, type MemberRole } from '@/lib/api-auth';

export const SHOPEE_COMING_SOON_CODE = 'SHOPEE_COMING_SOON';
export const SHOPEE_COMING_SOON_MESSAGE =
  'Integrasi Shopee sedang dalam beta terbatas. Hubungi admin untuk memperoleh akses.';

/** Comma-separated reviewer/tester emails that may use the Shopee beta. */
export const SHOPEE_BETA_ACCESS_EMAILS_ENV = 'SHOPEE_BETA_ACCESS_EMAILS';

function getShopeeBetaEmails() {
  return new Set(
    (process.env[SHOPEE_BETA_ACCESS_EMAILS_ENV] ?? '')
      .split(/[,;\n]/)
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function hasShopeeBetaAccess(auth: Pick<CompanyAuth, 'isSuperAdmin' | 'email'>) {
  if (auth.isSuperAdmin) return true;
  return getShopeeBetaEmails().has(auth.email.trim().toLowerCase());
}

export function canAccessMarketplacePlatform(
  auth: Pick<CompanyAuth, 'isSuperAdmin' | 'email'>,
  platform: MarketplacePlatform | string | null | undefined
) {
  return platform !== 'SHOPEE' || hasShopeeBetaAccess(auth);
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
