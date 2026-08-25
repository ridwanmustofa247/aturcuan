import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  requireCompanyAccess: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  requireCompanyAccess: mocks.requireCompanyAccess,
}));
import { canAccessMarketplacePlatform, requireMarketplaceAccess, SHOPEE_COMING_SOON_CODE } from './access';

const companyAccess = {
  ok: true as const,
  auth: {
    userId: 'user-1',
    companyId: 'company-1',
    role: 'OWNER' as const,
    email: 'owner@example.com',
    session: {},
    twoFactorEnabled: false,
    twoFactorVerified: true,
    isSuperAdmin: false,
  },
};

describe('requireMarketplaceAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireCompanyAccess.mockResolvedValue(companyAccess);
  });

  it('memerlukan fitur marketplace sambil tetap meneruskan hak tulis workspace', async () => {
    await expect(requireMarketplaceAccess({ write: true })).resolves.toEqual(companyAccess);
    expect(mocks.requireCompanyAccess).toHaveBeenCalledWith({
      write: true,
      feature: 'marketplace',
    });
  });

  it('meneruskan respons auth yang sudah gagal', async () => {
    const denied = {
      ok: false as const,
      response: new Response(null, { status: 401 }),
    };
    mocks.requireCompanyAccess.mockResolvedValue(denied);
    await expect(requireMarketplaceAccess()).resolves.toBe(denied);
  });

  it('membatasi Shopee untuk user yang bukan super admin', async () => {
    const result = await requireMarketplaceAccess({ platform: 'SHOPEE' });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(403);
      await expect(result.response.json()).resolves.toMatchObject({
        code: SHOPEE_COMING_SOON_CODE,
      });
    }
    expect(mocks.requireCompanyAccess).toHaveBeenCalledWith({ feature: 'marketplace' });
  });

  it('tetap mengizinkan TikTok dan Shopee untuk super admin', () => {
    expect(canAccessMarketplacePlatform({ isSuperAdmin: false }, 'TIKTOK_SHOP')).toBe(true);
    expect(canAccessMarketplacePlatform({ isSuperAdmin: false }, 'SHOPEE')).toBe(false);
    expect(canAccessMarketplacePlatform({ isSuperAdmin: true }, 'SHOPEE')).toBe(true);
  });
});
