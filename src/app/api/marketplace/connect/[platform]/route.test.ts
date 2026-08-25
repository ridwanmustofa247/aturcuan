import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  createState: vi.fn(),
  buildAuthorizationUrl: vi.fn(),
  marketplaceProvider: vi.fn(),
  parsePlatform: vi.fn(),
  getAppBaseUrl: vi.fn(),
}));

vi.mock('@/lib/marketplace/access', () => ({
  requireMarketplaceAccess: mocks.requireAccess,
}));
vi.mock('@/lib/marketplace/oauth', () => ({
  createMarketplaceOAuthState: mocks.createState,
}));
vi.mock('@/lib/marketplace/providers', () => ({
  marketplaceProvider: mocks.marketplaceProvider,
  parseMarketplacePlatform: mocks.parsePlatform,
}));
vi.mock('@/lib/app-url', () => ({
  getAppBaseUrl: mocks.getAppBaseUrl,
}));

import { GET } from './route';
import { POST as mobilePOST } from '@/app/api/mobile/marketplace/connect/[platform]/route';

const context = { params: Promise.resolve({ platform: 'shopee' }) };

describe('Shopee marketplace connection', () => {
  beforeEach(() => {
    mocks.requireAccess.mockResolvedValue({
      ok: true,
      auth: { companyId: 'company-1', userId: 'user-1', isSuperAdmin: true },
    });
    mocks.createState.mockResolvedValue('oauth-state');
    mocks.buildAuthorizationUrl.mockReturnValue('https://partner.example.test/authorize');
    mocks.marketplaceProvider.mockReturnValue({
      buildAuthorizationUrl: mocks.buildAuthorizationUrl,
    });
    mocks.parsePlatform.mockReturnValue('SHOPEE');
    mocks.getAppBaseUrl.mockImplementation((origin: string) => origin);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('memulai OAuth Shopee dari web', async () => {
    const response = await GET(
      new Request('https://app.example.test/api/marketplace/connect/shopee'),
      context
    );

    expect(response.status).toBe(307);
    expect(mocks.requireAccess).toHaveBeenCalledWith({
      write: true,
      roles: ['OWNER', 'ADMIN'],
      platform: 'SHOPEE',
    });
    expect(response.headers.get('location')).toBe('https://partner.example.test/authorize');
    expect(mocks.createState).toHaveBeenCalledWith({
      companyId: 'company-1',
      userId: 'user-1',
      platform: 'SHOPEE',
      redirectUri: 'https://app.example.test/api/marketplace/callback/shopee',
    });
    expect(mocks.marketplaceProvider).toHaveBeenCalledWith('SHOPEE');
  });

  it('mengembalikan URL OAuth Shopee untuk mobile', async () => {
    const response = await mobilePOST(
      new Request('https://app.example.test/api/mobile/marketplace/connect/shopee', {
        method: 'POST',
      }),
      context
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      authorizationUrl: 'https://partner.example.test/authorize',
    });
    expect(mocks.createState).toHaveBeenCalledWith({
      companyId: 'company-1',
      userId: 'user-1',
      platform: 'SHOPEE',
      redirectUri: 'https://app.example.test/api/marketplace/callback/shopee',
    });
    expect(mocks.marketplaceProvider).toHaveBeenCalledWith('SHOPEE');
  });

  it('menghentikan OAuth ketika pembatasan Shopee menolak akses', async () => {
    mocks.requireAccess.mockResolvedValue({
      ok: false,
      response: new Response(JSON.stringify({ code: 'SHOPEE_COMING_SOON' }), {
        status: 403,
        headers: { 'content-type': 'application/json' },
      }),
    });

    const response = await GET(
      new Request('https://app.example.test/api/marketplace/connect/shopee'),
      context
    );

    expect(response.status).toBe(403);
    expect(mocks.createState).not.toHaveBeenCalled();
    expect(mocks.marketplaceProvider).not.toHaveBeenCalled();
  });
});
