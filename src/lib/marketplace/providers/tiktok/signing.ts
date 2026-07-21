import { createHmac } from 'node:crypto';

export function signTikTokShopRequest(input: {
  appSecret: string;
  path: string;
  query: Record<string, string | number | undefined>;
  rawBody?: string;
  multipart?: boolean;
}): string {
  const sorted = Object.entries(input.query)
    .filter(([key, value]) => key !== 'sign' && key !== 'access_token' && value !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  const params = sorted.map(([key, value]) => `${key}${String(value)}`).join('');
  const body = input.multipart ? '' : input.rawBody ?? '';
  const base = `${input.appSecret}${input.path}${params}${body}${input.appSecret}`;
  return createHmac('sha256', input.appSecret).update(base).digest('hex');
}

export function signTikTokShopWebhook(
  rawBody: string,
  appKey: string,
  appSecret: string
): string {
  return createHmac('sha256', appSecret).update(`${appKey}${rawBody}`).digest('hex');
}

export function signTikTokShopWebhookRaw(rawBody: string, appSecret: string): string {
  return createHmac('sha256', appSecret).update(rawBody).digest('hex');
}

export function parseTikTokShopWebhookChallenge(rawBody: string): string | undefined {
  try {
    const payload = JSON.parse(rawBody) as {
      challenge?: unknown;
      data?: { challenge?: unknown } | string;
    };
    const data =
      typeof payload.data === 'string'
        ? (JSON.parse(payload.data) as { challenge?: unknown })
        : payload.data;
    const challenge = payload.challenge ?? data?.challenge;
    return typeof challenge === 'string' && challenge ? challenge : undefined;
  } catch {
    return undefined;
  }
}
