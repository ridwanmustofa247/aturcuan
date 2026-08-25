import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    mocks.requireCompanyAccess.mockResolvedValue(companyAccess);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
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

  it('mengizinkan email tester yang ada dalam allow-list Shopee beta', async () => {
    vi.stubEnv('SHOPEE_BETA_ACCESS_EMAILS', 'reviewer@example.com, pilot@example.com');
    const betaAccess = {
      ...companyAccess,
      auth: { ...companyAccess.auth, email: 'Reviewer@Example.com' },
    };
    mocks.requireCompanyAccess.mockResolvedValue(betaAccess);

    await expect(requireMarketplaceAccess({ platform: 'SHOPEE' })).resolves.toEqual(betaAccess);
    expect(canAccessMarketplacePlatform(betaAccess.auth, 'SHOPEE')).toBe(true);
    expect(
      canAccessMarketplacePlatform(
        { isSuperAdmin: false, email: 'outside@example.com' },
        'SHOPEE'
      )
    ).toBe(false);
  });

  it('tetap mengizinkan TikTok dan Shopee untuk super admin', () => {
    expect(
      canAccessMarketplacePlatform({ isSuperAdmin: false, email: 'owner@example.com' }, 'TIKTOK_SHOP')
    ).toBe(true);
    expect(
      canAccessMarketplacePlatform({ isSuperAdmin: false, email: 'owner@example.com' }, 'SHOPEE')
    ).toBe(false);
    expect(
      canAccessMarketplacePlatform({ isSuperAdmin: true, email: 'admin@example.com' }, 'SHOPEE')
    ).toBe(true);
  });
});
