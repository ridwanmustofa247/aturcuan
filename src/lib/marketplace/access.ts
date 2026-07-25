import 'server-only';
import { requireCompanyAccess, type MemberRole } from '@/lib/api-auth';

/**
 * Marketplace tersedia untuk seluruh anggota workspace yang sudah masuk.
 * Hak ubah dan peran khusus tetap diteruskan ke pemeriksaan akses workspace.
 */
export async function requireMarketplaceAccess(
  options: { write?: boolean; roles?: MemberRole[] } = {}
) {
  return requireCompanyAccess(options);
}
