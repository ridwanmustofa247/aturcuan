import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  requireCompanyAccess: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  requireCompanyAccess: mocks.requireCompanyAccess,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { user: { findUnique: mocks.findUnique } },
}));

import { requireMarketplacePreviewAccess } from './access';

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

describe('requireMarketplacePreviewAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireCompanyAccess.mockResolvedValue(companyAccess);
  });

  it('mengizinkan super admin tanpa bergantung pada paket workspace', async () => {
    mocks.findUnique.mockResolvedValue({ isSuperAdmin: true });
    await expect(requireMarketplacePreviewAccess({ write: true })).resolves.toEqual(companyAccess);
    expect(mocks.requireCompanyAccess).toHaveBeenCalledWith({ write: true });
  });

  it('menolak pengguna biasa dengan status coming soon', async () => {
    mocks.findUnique.mockResolvedValue({ isSuperAdmin: false });
    const result = await requireMarketplacePreviewAccess();
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected access to be denied');
    expect(result.response.status).toBe(403);
    await expect(result.response.json()).resolves.toMatchObject({
      code: 'MARKETPLACE_COMING_SOON',
    });
  });

  it('meneruskan respons auth yang sudah gagal', async () => {
    const denied = {
      ok: false as const,
      response: new Response(null, { status: 401 }),
    };
    mocks.requireCompanyAccess.mockResolvedValue(denied);
    await expect(requireMarketplacePreviewAccess()).resolves.toBe(denied);
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });
});
