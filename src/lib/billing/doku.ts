import crypto from 'crypto';
import type { BillingInterval, SubscriptionPlan } from '@/lib/subscription/types';
import { planPriceIdr } from '@/lib/subscription/types';
import { timingSafeEqualString } from '@/lib/security-tokens';

const CHECKOUT_SANDBOX = 'https://api-sandbox.doku.com/checkout/v1/payment';
const CHECKOUT_PRODUCTION = 'https://api.doku.com/checkout/v1/payment';
const STATUS_SANDBOX = 'https://api-sandbox.doku.com/orders/v1/status';
const STATUS_PRODUCTION = 'https://api.doku.com/orders/v1/status';
const CHECKOUT_PATH = '/checkout/v1/payment';
const WEBHOOK_PATH = '/api/billing/webhook';

function getClientId() {
  return process.env.DOKU_CLIENT_ID || '';
}

function getSecretKey() {
  return process.env.DOKU_SECRET_KEY || '';
}

function isProduction() {
  return process.env.DOKU_IS_PRODUCTION === 'true';
}

export function isDokuConfigured() {
  return Boolean(getClientId() && getSecretKey());
}

export function getAppBaseUrl() {
  return (process.env.NEXTAUTH_URL || process.env.APP_URL || 'http://localhost:3000').replace(
    /\/$/,
    ''
  );
}

export type CheckoutInput = {
  orderId: string;
  plan: Exclude<SubscriptionPlan, 'FREE'>;
  interval: BillingInterval;
  companyId: string;
  customerEmail: string;
  customerName: string;
};

function truncateText(value: string, max: number) {
  const cleaned = value.replace(/[^\w\s./&()-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= max) return cleaned;
  return cleaned.slice(0, max - 1).trimEnd() + '…';
}

function generateDigest(jsonBody: string) {
  return crypto.createHash('sha256').update(jsonBody).digest('base64');
}

export function generateDokuSignature(params: {
  clientId: string;
  requestId: string;
  requestTimestamp: string;
  requestTarget: string;
  digest?: string;
  secretKey: string;
}) {
  const lines = [
    `Client-Id:${params.clientId}`,
    `Request-Id:${params.requestId}`,
    `Request-Timestamp:${params.requestTimestamp}`,
    `Request-Target:${params.requestTarget}`,
  ];
  if (params.digest) {
    lines.push(`Digest:${params.digest}`);
  }
  const component = lines.join('\n');
  const hmac = crypto.createHmac('sha256', params.secretKey).update(component).digest('base64');
  return `HMACSHA256=${hmac}`;
}

function buildAuthHeaders(opts: {
  requestId: string;
  requestTarget: string;
  body?: string;
}) {
  const clientId = getClientId();
  const secretKey = getSecretKey();
  if (!clientId || !secretKey) {
    throw new Error('DOKU belum dikonfigurasi');
  }

  const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const digest = opts.body ? generateDigest(opts.body) : undefined;
  const signature = generateDokuSignature({
    clientId,
    requestId: opts.requestId,
    requestTimestamp,
    requestTarget: opts.requestTarget,
    digest,
    secretKey,
  });

  const headers: Record<string, string> = {
    'Client-Id': clientId,
    'Request-Id': opts.requestId,
    'Request-Timestamp': requestTimestamp,
    Signature: signature,
    Accept: 'application/json',
  };
  if (opts.body) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export async function createCheckoutPayment(input: CheckoutInput) {
  if (!isDokuConfigured()) {
    throw new Error('DOKU belum dikonfigurasi');
  }

  const amount = planPriceIdr(input.plan, input.interval);
  const periodLabel = input.interval === 'yearly' ? 'Tahunan' : 'Bulanan';
  const itemName = truncateText(`AturCuan ${input.plan} ${periodLabel}`, 50);
  const baseUrl = getAppBaseUrl();
  const callbackParams = new URLSearchParams({
    paid: '1',
    orderId: input.orderId,
    plan: input.plan,
    interval: input.interval,
  });

  const payload = {
    order: {
      amount,
      invoice_number: input.orderId,
      currency: 'IDR',
      callback_url: `${baseUrl}/billing?${callbackParams.toString()}`,
      callback_url_cancel: `${baseUrl}/billing?canceled=1`,
      language: 'ID',
      auto_redirect: true,
      line_items: [
        {
          id: `plan-${input.plan.toLowerCase()}-${input.interval}`.slice(0, 50),
          name: itemName,
          price: amount,
          quantity: 1,
        },
      ],
    },
    payment: {
      payment_due_date: 60,
    },
    customer: {
      id: input.companyId.slice(0, 50),
      name: truncateText(input.customerName || 'Customer', 50),
      email: input.customerEmail || undefined,
    },
    additional_info: {
      override_notification_url: `${baseUrl}${WEBHOOK_PATH}`,
    },
  };

  const body = JSON.stringify(payload);
  const requestId = crypto.randomUUID();
  const headers = buildAuthHeaders({
    requestId,
    requestTarget: CHECKOUT_PATH,
    body,
  });

  const url = isProduction() ? CHECKOUT_PRODUCTION : CHECKOUT_SANDBOX;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body,
  });

  const data = (await res.json().catch(() => ({}))) as {
    message?: string | string[];
    error?: { message?: string };
    response?: {
      message?: string;
      payment?: { url?: string };
    };
    payment?: { url?: string };
  };

  if (!res.ok) {
    const message =
      (Array.isArray(data.message) ? data.message.join(', ') : data.message) ||
      data.error?.message ||
      data.response?.message ||
      'Gagal membuat transaksi DOKU';
    throw new Error(message);
  }

  const paymentUrl = data.response?.payment?.url || data.payment?.url;
  if (!paymentUrl) {
    throw new Error('DOKU tidak mengembalikan URL pembayaran');
  }

  return { paymentUrl, requestId };
}

export function verifyDokuNotificationSignature(params: {
  headers: Headers | Record<string, string | null | undefined>;
  rawBody: string;
  requestTarget?: string;
}) {
  const secretKey = getSecretKey();
  if (!secretKey) return false;

  const getHeader = (name: string) => {
    if (params.headers instanceof Headers) {
      return (
        params.headers.get(name) ||
        params.headers.get(name.toLowerCase()) ||
        params.headers.get(name.toUpperCase()) ||
        ''
      );
    }
    const entries = Object.entries(params.headers);
    const found = entries.find(([key]) => key.toLowerCase() === name.toLowerCase());
    return found?.[1] || '';
  };

  const clientId = String(getHeader('Client-Id') || '');
  const requestId = String(getHeader('Request-Id') || '');
  const requestTimestamp = String(getHeader('Request-Timestamp') || '');
  const signature = String(getHeader('Signature') || '');
  if (!clientId || !requestId || !requestTimestamp || !signature) return false;

  const digest = params.rawBody ? generateDigest(params.rawBody) : undefined;
  const expected = generateDokuSignature({
    clientId,
    requestId,
    requestTimestamp,
    requestTarget: params.requestTarget || WEBHOOK_PATH,
    digest,
    secretKey,
  });

  return timingSafeEqualString(expected, signature);
}

export function isSuccessfulDokuPayment(status: string | undefined | null) {
  return String(status || '').toUpperCase() === 'SUCCESS';
}

export type DokuNotificationBody = {
  order?: { invoice_number?: string; amount?: number };
  transaction?: { status?: string; date?: string; original_request_id?: string };
};

export function extractInvoiceFromNotification(body: DokuNotificationBody) {
  return body.order?.invoice_number || '';
}

export async function fetchDokuOrderStatus(invoiceNumber: string) {
  if (!isDokuConfigured()) {
    throw new Error('DOKU belum dikonfigurasi');
  }

  const requestId = crypto.randomUUID();
  const path = `/orders/v1/status/${encodeURIComponent(invoiceNumber)}`;
  const headers = buildAuthHeaders({
    requestId,
    requestTarget: path,
  });

  const base = isProduction() ? STATUS_PRODUCTION : STATUS_SANDBOX;
  const res = await fetch(`${base}/${encodeURIComponent(invoiceNumber)}`, {
    method: 'GET',
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as {
    message?: string;
    transaction?: { status?: string };
    order?: { invoice_number?: string; status?: string; amount?: number };
  };

  if (!res.ok) {
    throw new Error(data.message || 'Gagal memverifikasi status pembayaran DOKU');
  }

  return data;
}
