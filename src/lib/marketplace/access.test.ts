import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  requireCompanyAccess: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  requireCompanyAccess: mocks.requireCompanyAccess,
}));
import { requireMarketplaceAccess } from './access';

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
});
