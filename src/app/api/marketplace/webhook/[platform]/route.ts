import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { marketplaceProvider, parseMarketplacePlatform } from '@/lib/marketplace/providers';
import { syncMarketplaceConnection } from '@/lib/marketplace/sync';
import {
  claimMarketplaceWebhook,
  completeMarketplaceWebhook,
  failMarketplaceWebhook,
} from '@/lib/marketplace/webhooks';
import { parseTikTokShopWebhookChallenge } from '@/lib/marketplace/providers/tiktok/signing';
import { revokeMarketplaceConnection } from '@/lib/marketplace/connections';

export const runtime = 'nodejs';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ platform: string }> }
) {
  const platform = parseMarketplacePlatform((await params).platform);
  if (!platform) return NextResponse.json({ error: 'Platform tidak didukung' }, { status: 404 });
  const challenge = new URL(request.url).searchParams.get('challenge');
  if (platform === 'TIKTOK_SHOP' && challenge) {
    return NextResponse.json({ challenge });
  }
  return NextResponse.json({ error: 'Validation challenge tidak tersedia' }, { status: 400 });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ platform: string }> }
) {
  const platform = parseMarketplacePlatform((await params).platform);
  if (!platform) return NextResponse.json({ error: 'Platform tidak didukung' }, { status: 404 });

  const rawBody = await request.text();
  if (platform === 'TIKTOK_SHOP') {
    const challenge = parseTikTokShopWebhookChallenge(rawBody);
    if (challenge) return NextResponse.json({ challenge });
  }
  const signature =
    request.headers.get('authorization') ??
    request.headers.get('x-tts-hmac-sha256');
  const provider = marketplaceProvider(platform);
  try {
    if (!provider.verifyWebhook(rawBody, signature)) {
      return NextResponse.json({ error: 'Signature tidak valid' }, { status: 403 });
    }
  } catch (error) {
    console.error('Marketplace webhook configuration error', error);
    return NextResponse.json({ error: 'Webhook belum dikonfigurasi' }, { status: 503 });
  }

  let event: ReturnType<typeof provider.parseWebhook>;
  try {
    event = provider.parseWebhook(rawBody);
  } catch {
    return NextResponse.json({ error: 'Payload webhook tidak valid' }, { status: 400 });
  }
  if (!event.eventId) {
    return NextResponse.json({ error: 'Event ID tidak tersedia' }, { status: 400 });
  }

  const connection = event.externalShopId
    ? await prisma.marketplaceConnection.findFirst({
        where: { platform, externalShopId: event.externalShopId, status: 'ACTIVE' },
      })
    : null;
  if (!connection) return NextResponse.json({ ok: true, ignored: true });

  const claimed = await claimMarketplaceWebhook({
    platform,
    eventId: event.eventId,
    connectionId: connection.id,
  });
  if (!claimed) return NextResponse.json({ ok: true, duplicate: true });

  try {
    const eventType = event.eventType?.toUpperCase() ?? '';
    if (
      platform === 'TIKTOK_SHOP' &&
      (eventType === 'SELLER_DEAUTHORIZATION' || eventType === 'SELLER_AUTHORIZATION_REVOKED')
    ) {
      await revokeMarketplaceConnection(connection.companyId, connection.id);
      await completeMarketplaceWebhook(platform, event.eventId);
      return NextResponse.json({ ok: true, connectionRevoked: true });
    }

    const resource =
      eventType.includes('PRODUCT')
        ? 'PRODUCTS'
        : eventType.includes('FINANCE') || eventType.includes('STATEMENT')
          ? 'FINANCE'
          : 'ORDERS';
    await syncMarketplaceConnection({
      companyId: connection.companyId,
      connectionId: connection.id,
      resource,
      trigger: 'WEBHOOK',
      from: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      orderIds: resource === 'ORDERS' && event.orderId ? [event.orderId] : undefined,
    });
    await completeMarketplaceWebhook(platform, event.eventId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    await failMarketplaceWebhook(platform, event.eventId, error);
    console.error('POST /api/marketplace/webhook/[platform]', error);
    return NextResponse.json({ error: 'Pemrosesan webhook gagal' }, { status: 500 });
  }
}
