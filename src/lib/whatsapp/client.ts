import crypto from 'crypto';

const GRAPH_API = 'https://graph.facebook.com/v22.0';

function getConfig() {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
  return { token, phoneNumberId, appSecret, verifyToken };
}

export function isWhatsAppConfigured(): boolean {
  const { token, phoneNumberId } = getConfig();
  return Boolean(token && phoneNumberId);
}

export function getWhatsAppVerifyToken(): string | undefined {
  return getConfig().verifyToken;
}

/** Digits-only E.164 of the Cloud API business number (for wa.me deep links). */
export function getWhatsAppBotDisplayNumber(): string | undefined {
  const raw = process.env.WHATSAPP_DISPLAY_NUMBER || process.env.BUSINESS_WHATSAPP || '';
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10 ? digits : undefined;
}

/** Prefills chat so the user initiates the conversation (free service window). */
export function buildPairingDeepLink(pairingCode: string): string | null {
  const bot = getWhatsAppBotDisplayNumber();
  if (!bot || !/^\d{8}$/.test(pairingCode)) return null;
  const text = encodeURIComponent(`DAFTAR ${pairingCode}`);
  return `https://wa.me/${bot}?text=${text}`;
}

/** Verify Meta X-Hub-Signature-256 for webhook body. */
export function verifyWhatsAppSignature(rawBody: string, signatureHeader: string | null): boolean {
  const { appSecret } = getConfig();
  if (!appSecret) {
    // Reject unless explicitly opted out for local-only testing.
    return (
      process.env.NODE_ENV !== 'production' &&
      process.env.WHATSAPP_SKIP_SIGNATURE === '1'
    );
  }
  if (!signatureHeader?.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  const received = signatureHeader.slice('sha256='.length);
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(received, 'utf8'));
  } catch {
    return false;
  }
}

export async function sendWhatsAppText(toPhoneE164: string, body: string): Promise<boolean> {
  const { token, phoneNumberId } = getConfig();
  if (!token || !phoneNumberId) {
    console.warn('[whatsapp] not configured — skip send');
    return false;
  }

  const to = toPhoneE164.replace(/\D/g, '');
  const res = await fetch(`${GRAPH_API}/${phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { preview_url: false, body: body.slice(0, 4000) },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error(
      '[whatsapp] send failed',
      res.status,
      'phoneNumberId…' + phoneNumberId.slice(-4),
      errText.slice(0, 400)
    );
    return false;
  }
  // Last 4 of Phone Number ID — compare with Meta test vs production to see which credentials sent the reply.
  console.log(
    '[whatsapp] sent ok to',
    to.slice(0, 6) + '…',
    'via phoneNumberId…' + phoneNumberId.slice(-4)
  );
  return true;
}

export type IncomingWhatsAppMessage = {
  from: string;
  text: string;
  messageId: string;
  timestamp: string;
};

export function extractIncomingMessages(payload: unknown): IncomingWhatsAppMessage[] {
  const out: IncomingWhatsAppMessage[] = [];
  const body = payload as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: Array<{
            from?: string;
            id?: string;
            timestamp?: string;
            type?: string;
            text?: { body?: string };
            button?: { text?: string };
            interactive?: {
              button_reply?: { title?: string };
              list_reply?: { title?: string };
            };
          }>;
        };
      }>;
    }>;
  };

  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      for (const msg of change.value?.messages || []) {
        let text = '';
        if (msg.type === 'text' && msg.text?.body) text = msg.text.body;
        else if (msg.button?.text) text = msg.button.text;
        else if (msg.interactive?.button_reply?.title) text = msg.interactive.button_reply.title;
        else if (msg.interactive?.list_reply?.title) text = msg.interactive.list_reply.title;
        else continue;

        if (!msg.from || !msg.id) continue;
        out.push({
          from: msg.from,
          text: text.trim(),
          messageId: msg.id,
          timestamp: msg.timestamp || String(Date.now()),
        });
      }
    }
  }
  return out;
}
