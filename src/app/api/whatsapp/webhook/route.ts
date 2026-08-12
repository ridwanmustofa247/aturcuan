import { NextResponse } from 'next/server';
import {
  extractIncomingMessages,
  getWhatsAppVerifyToken,
  verifyWhatsAppSignature,
} from '@/lib/whatsapp/client';
import { handleIncomingWhatsAppMessage } from '@/lib/whatsapp/bot';
import { checkRateLimitAsync } from '@/lib/rate-limit';
import {
  claimWhatsAppMessage,
  completeWhatsAppMessage,
  failWhatsAppMessage,
} from '@/lib/whatsapp/security';

export const runtime = 'nodejs';

/** Meta webhook verification (subscribe). */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');
  const verifyToken = getWhatsAppVerifyToken();

  if (mode === 'subscribe' && token && verifyToken && token === verifyToken && challenge) {
    return new NextResponse(challenge, { status: 200 });
  }

  return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
}

/** Incoming WhatsApp messages. */
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-hub-signature-256');
    const signatureOk = verifyWhatsAppSignature(rawBody, signature);

    if (!signatureOk) {
      console.warn('[whatsapp] invalid signature — check WHATSAPP_APP_SECRET');
      if (
        process.env.NODE_ENV !== 'production' &&
        process.env.WHATSAPP_SKIP_SIGNATURE === '1'
      ) {
        // Local-only bypass — never enable in production.
      } else {
        return NextResponse.json({ error: 'Invalid signature' }, { status: 403 });
      }
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const messages = extractIncomingMessages(payload);
    console.log('[whatsapp] webhook POST, messages:', messages.length);

    for (const msg of messages) {
      const rateLimit = await checkRateLimitAsync(msg.from, {
        name: 'whatsapp-inbound',
        limit: 60,
        windowMs: 60_000,
      });
      if (!rateLimit.ok) {
        console.warn('[whatsapp] inbound rate limited', msg.from.slice(0, 6) + '…');
        continue;
      }

      const claimed = await claimWhatsAppMessage(msg.messageId, msg.from);
      if (!claimed) {
        console.log('[whatsapp] duplicate ignored', msg.messageId);
        continue;
      }

      try {
        console.log('[whatsapp] inbound from', msg.from, 'len', msg.text.length);
        await handleIncomingWhatsAppMessage(msg.from, msg.text, msg.messageId);
        await completeWhatsAppMessage(msg.messageId);
      } catch (err) {
        await failWhatsAppMessage(msg.messageId, err);
        console.error('[whatsapp] message handler error', err);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[whatsapp] webhook error', error);
    return NextResponse.json({ ok: true });
  }
}
