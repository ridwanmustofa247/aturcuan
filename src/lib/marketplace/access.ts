import 'server-only';
import { requireCompanyAccess, type MemberRole } from '@/lib/api-auth';

/** Marketplace tersedia mulai paket Pro. */
export async function requireMarketplaceAccess(
  options: { write?: boolean; roles?: MemberRole[] } = {}
) {
  return requireCompanyAccess({ ...options, feature: 'marketplace' });
}
