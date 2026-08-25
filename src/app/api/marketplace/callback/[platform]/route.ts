import { NextResponse } from 'next/server';
import { hasShopeeBetaAccess } from '@/lib/marketplace/access';
import { saveMarketplaceConnection } from '@/lib/marketplace/connections';
import { consumeMarketplaceOAuthState } from '@/lib/marketplace/oauth';
import { marketplaceProvider, parseMarketplacePlatform } from '@/lib/marketplace/providers';
import { getAppBaseUrl } from '@/lib/app-url';
import { prisma } from '@/lib/prisma';

function marketplaceRedirect(request: Request, result: string) {
  const origin = getAppBaseUrl(new URL(request.url).origin);
  return NextResponse.redirect(new URL(`/marketplace?connection=${result}`, origin));
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ platform: string }> }
) {
  const platform = parseMarketplacePlatform((await params).platform);
  if (!platform) return marketplaceRedirect(request, 'unsupported');

  const query = new URL(request.url).searchParams;
  const state = query.get('state');
  const code = query.get('code') || query.get('auth_code');
  const shopId = query.get('shop_id') || undefined;
  if (!state || !code) return marketplaceRedirect(request, 'invalid_callback');

  const stored = await consumeMarketplaceOAuthState(state);
  if (!stored || stored.platform !== platform) return marketplaceRedirect(request, 'invalid_state');

  // OAuth returns without the original session. Verify the current database role
  // before exchanging the code so a stale state cannot grant Shopee access.
  if (platform === 'SHOPEE') {
    const user = await prisma.user.findUnique({
      where: { id: stored.userId },
      select: { email: true, isSuperAdmin: true },
    });
    if (!user || !hasShopeeBetaAccess(user)) return marketplaceRedirect(request, 'coming_soon');
  }

  try {
    const token = await marketplaceProvider(platform).exchangeAuthorizationCode({
      code,
      shopId,
      redirectUri: stored.redirectUri,
    });
    await saveMarketplaceConnection({
      companyId: stored.companyId,
      userId: stored.userId,
      platform,
      token,
    });
    return marketplaceRedirect(request, 'success');
  } catch (error) {
    console.error('GET /api/marketplace/callback/[platform]', error);
    return marketplaceRedirect(request, 'failed');
  }
}
