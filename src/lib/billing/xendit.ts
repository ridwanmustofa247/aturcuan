import type { BillingInterval, SubscriptionPlan } from '@/lib/subscription/types';
import { timingSafeEqualString } from '@/lib/security-tokens';
import { getAppBaseUrl as getConfiguredAppBaseUrl } from '@/lib/app-url';

const PAYMENT_SESSION_PATH = '/sessions';

function getSecretKey() {
  return process.env.XENDIT_SECRET_KEY || '';
}

function getWebhookToken() {
  return process.env.XENDIT_WEBHOOK_TOKEN || '';
}

function getApiBaseUrl() {
  return (process.env.XENDIT_API_URL || 'https://api.xendit.co').replace(/\/$/, '');
}

export function getAppBaseUrl() {
  return getConfiguredAppBaseUrl();
}

export function isXenditConfigured() {
  return Boolean(getSecretKey() && getWebhookToken());
}

function xenditHeaders() {
  const secretKey = getSecretKey();
  if (!secretKey) throw new Error('Xendit belum dikonfigurasi');

  return {
    Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString('base64')}`,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
}

function cleanText(value: string, max: number) {
  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, max);
}

function getErrorMessage(data: unknown, fallback: string) {
  if (!data || typeof data !== 'object') return fallback;
  const message = (data as { message?: unknown; error_code?: unknown }).message;
  if (typeof message === 'string' && message) return message;
  const errorCode = (data as { error_code?: unknown }).error_code;
  if (typeof errorCode === 'string' && errorCode) return errorCode;
  return fallback;
}

function getReturnUrl(path: string) {
  const baseUrl = getAppBaseUrl();
  if (!baseUrl.startsWith('https://')) {
    throw new Error('APP_URL atau NEXTAUTH_URL harus memakai HTTPS untuk checkout Xendit.');
  }
  return `${baseUrl}${path}`;
}

export type XenditCheckoutInput = {
  orderId: string;
  plan: Exclude<SubscriptionPlan, 'FREE'>;
  interval: BillingInterval;
  companyId: string;
  amount: number;
  priceVersionId: string;
};

export type XenditPaymentSession = {
  payment_session_id?: string;
  reference_id?: string;
  status?: string;
  amount?: number;
  currency?: string;
  payment_link_url?: string | null;
  payment_id?: string | null;
  payment_request_id?: string | null;
};

/** Creates a one-time hosted checkout. Renewal remains explicit in AturCuan. */
export async function createXenditPaymentSession(input: XenditCheckoutInput) {
  if (!isXenditConfigured()) {
    throw new Error('Xendit belum dikonfigurasi lengkap');
  }

  const amount = input.amount;
  const periodLabel = input.interval === 'yearly' ? 'Tahunan' : 'Bulanan';
  const callbackParams = new URLSearchParams({
    paid: '1',
    orderId: input.orderId,
    plan: input.plan,
    interval: input.interval,
  });
  const itemName = cleanText(`AturCuan ${input.plan} ${periodLabel}`, 255);

  const payload = {
    reference_id: input.orderId,
    session_type: 'PAY',
    mode: 'PAYMENT_LINK',
    amount,
    currency: 'IDR',
    country: 'ID',
    capture_method: 'AUTOMATIC',
    allow_save_payment_method: 'DISABLED',
    locale: 'id',
    description: `${itemName} untuk workspace AturCuan`,
    success_return_url: getReturnUrl(`/billing?${callbackParams.toString()}`),
    cancel_return_url: getReturnUrl('/billing?canceled=1'),
    items: [
      {
        reference_id: `plan${input.plan.toLowerCase()}${input.interval}`,
        name: itemName,
        type: 'DIGITAL_SERVICE',
        category: 'Software',
        description: `Langganan ${periodLabel} AturCuan`,
        net_unit_amount: amount,
        quantity: 1,
      },
    ],
    metadata: {
      companyId: input.companyId,
      orderId: input.orderId,
      plan: input.plan,
      interval: input.interval,
      priceVersionId: input.priceVersionId,
    },
  };

  const res = await fetch(`${getApiBaseUrl()}${PAYMENT_SESSION_PATH}`, {
    method: 'POST',
    headers: xenditHeaders(),
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as XenditPaymentSession;

  if (!res.ok) {
    throw new Error(getErrorMessage(data, 'Gagal membuat sesi pembayaran Xendit'));
  }
  if (!data.payment_link_url || !data.payment_session_id) {
    throw new Error('Xendit tidak mengembalikan sesi checkout yang valid');
  }
  const paymentUrl = new URL(data.payment_link_url);
  if (
    paymentUrl.protocol !== 'https:' ||
    (paymentUrl.hostname !== 'xendit.co' && !paymentUrl.hostname.endsWith('.xendit.co'))
  ) {
    throw new Error('Xendit mengembalikan URL pembayaran yang tidak tepercaya');
  }

  return {
    paymentUrl: paymentUrl.toString(),
    paymentSessionId: data.payment_session_id,
  };
}

export async function fetchXenditPaymentSession(paymentSessionId: string) {
  if (!getSecretKey()) throw new Error('Xendit belum dikonfigurasi');

  const res = await fetch(
    `${getApiBaseUrl()}${PAYMENT_SESSION_PATH}/${encodeURIComponent(paymentSessionId)}`,
    { headers: xenditHeaders() }
  );
  const data = (await res.json().catch(() => ({}))) as XenditPaymentSession;

  if (!res.ok) {
    throw new Error(getErrorMessage(data, 'Gagal memeriksa status pembayaran Xendit'));
  }
  return data;
}

export type XenditPaymentSessionWebhook = {
  event?: string;
  data?: XenditPaymentSession;
};

export function verifyXenditWebhookToken(headers: Headers | Record<string, string | null | undefined>) {
  const webhookToken = getWebhookToken();
  if (!webhookToken) return false;

  const received =
    headers instanceof Headers
      ? headers.get('x-callback-token') || ''
      : Object.entries(headers).find(([key]) => key.toLowerCase() === 'x-callback-token')?.[1] || '';

  return timingSafeEqualString(webhookToken, String(received));
}

export function isCompletedXenditSession(session: XenditPaymentSession | undefined | null) {
  return String(session?.status || '').toUpperCase() === 'COMPLETED';
}

export function isCompletedXenditWebhook(webhook: XenditPaymentSessionWebhook) {
  return (
    webhook.event === 'payment_session.completed' && isCompletedXenditSession(webhook.data)
  );
}
