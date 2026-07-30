import crypto from 'crypto';
import type { BillingInterval, SubscriptionPlan } from '@/lib/subscription/types';
import { timingSafeEqualString } from '@/lib/security-tokens';
import { getAppBaseUrl } from '@/lib/app-url';

const SNAP_SANDBOX_API = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
const SNAP_PRODUCTION_API = 'https://app.midtrans.com/snap/v1/transactions';
const STATUS_SANDBOX_API = 'https://api.sandbox.midtrans.com';
const STATUS_PRODUCTION_API = 'https://api.midtrans.com';

function getServerKey() {
  return process.env.MIDTRANS_SERVER_KEY || '';
}

function isProduction() {
  return process.env.MIDTRANS_IS_PRODUCTION === 'true';
}

function midtransHeaders() {
  const serverKey = getServerKey();
  if (!serverKey) throw new Error('Midtrans belum dikonfigurasi');

  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`,
  };
}

function cleanText(value: string, max: number) {
  return value
    .replace(/[^\p{L}\p{N}\s./&()-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function getErrorMessage(data: unknown, fallback: string) {
  if (!data || typeof data !== 'object') return fallback;
  const errorMessages = (data as { error_messages?: unknown }).error_messages;
  if (Array.isArray(errorMessages)) {
    const messages = errorMessages.filter((item): item is string => typeof item === 'string');
    if (messages.length) return messages.join(', ');
  }
  const statusMessage = (data as { status_message?: unknown }).status_message;
  return typeof statusMessage === 'string' && statusMessage ? statusMessage : fallback;
}

export function isTrustedMidtransRedirectUrl(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      (url.hostname === 'app.midtrans.com' ||
        url.hostname === 'app.sandbox.midtrans.com') &&
      url.pathname.startsWith('/snap/')
    );
  } catch {
    return false;
  }
}

export function isMidtransConfigured() {
  return Boolean(getServerKey());
}

export type MidtransCheckoutInput = {
  orderId: string;
  plan: Exclude<SubscriptionPlan, 'FREE'>;
  interval: BillingInterval;
  companyId: string;
  companyName: string;
  customerEmail: string;
  customerName: string;
  amount: number;
};

type MidtransSnapResponse = {
  token?: string;
  redirect_url?: string;
  error_messages?: string[];
  status_message?: string;
};

export type MidtransTransactionStatus = {
  order_id?: string;
  transaction_id?: string;
  transaction_status?: string;
  fraud_status?: string;
  status_code?: string;
  status_message?: string;
  gross_amount?: string;
  currency?: string;
};

/** Creates a one-time Snap checkout. Renewal remains explicit in AturCuan. */
export async function createSnapTransaction(input: MidtransCheckoutInput) {
  if (!isMidtransConfigured()) {
    throw new Error('Midtrans belum dikonfigurasi lengkap');
  }
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new Error('Nominal checkout Midtrans tidak valid');
  }

  const periodLabel = input.interval === 'yearly' ? 'Tahunan' : 'Bulanan';
  const itemName = cleanText(`AturCuan ${input.plan} ${periodLabel}`, 50);
  const finishUrl = new URL('/billing', getAppBaseUrl());
  finishUrl.searchParams.set('midtrans', 'return');
  finishUrl.searchParams.set('orderId', input.orderId);
  const payload = {
    transaction_details: {
      order_id: input.orderId,
      gross_amount: input.amount,
    },
    customer_details: {
      first_name: cleanText(input.customerName || 'Customer', 50),
      email: input.customerEmail || undefined,
    },
    item_details: [
      {
        id: `plan-${input.plan.toLowerCase()}-${input.interval}`.slice(0, 50),
        price: input.amount,
        quantity: 1,
        name: itemName,
      },
    ],
    custom_field1: input.companyId,
    custom_field2: input.plan,
    custom_field3: input.interval,
    expiry: {
      unit: 'day',
      duration: 1,
    },
    page_expiry: {
      unit: 'day',
      duration: 1,
    },
    callbacks: {
      finish: finishUrl.toString(),
    },
  };

  const res = await fetch(isProduction() ? SNAP_PRODUCTION_API : SNAP_SANDBOX_API, {
    method: 'POST',
    headers: midtransHeaders(),
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as MidtransSnapResponse;

  if (!res.ok) {
    throw new Error(getErrorMessage(data, 'Gagal membuat transaksi Midtrans'));
  }
  if (!data.token) {
    throw new Error('Midtrans tidak mengembalikan token Snap yang valid');
  }
  if (!data.redirect_url || !isTrustedMidtransRedirectUrl(data.redirect_url)) {
    throw new Error('Midtrans mengembalikan URL pembayaran yang tidak tepercaya');
  }

  return {
    redirectUrl: data.redirect_url,
  };
}

export async function fetchMidtransTransactionStatus(orderId: string) {
  if (!getServerKey()) throw new Error('Midtrans belum dikonfigurasi');
  if (!orderId) throw new Error('Order ID Midtrans tidak valid');

  const apiBase = isProduction() ? STATUS_PRODUCTION_API : STATUS_SANDBOX_API;
  const res = await fetch(`${apiBase}/v2/${encodeURIComponent(orderId)}/status`, {
    headers: midtransHeaders(),
  });
  const data = (await res.json().catch(() => ({}))) as MidtransTransactionStatus;

  if (!res.ok) {
    throw new Error(getErrorMessage(data, 'Gagal memeriksa status pembayaran Midtrans'));
  }
  return data;
}

export function verifyMidtransSignature(body: Record<string, unknown>) {
  const serverKey = getServerKey();
  if (!serverKey) return false;

  const orderId = typeof body.order_id === 'string' ? body.order_id : '';
  const statusCode = typeof body.status_code === 'string' ? body.status_code : '';
  const grossAmount = typeof body.gross_amount === 'string' ? body.gross_amount : '';
  const signatureKey = typeof body.signature_key === 'string' ? body.signature_key : '';
  if (!orderId || !statusCode || !grossAmount || !signatureKey) return false;

  const expected = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');

  return timingSafeEqualString(expected, signatureKey);
}

export function isSuccessfulMidtransPayment(
  transactionStatus: string | undefined,
  fraudStatus: string | undefined,
  statusCode = '200'
) {
  if (statusCode !== '200') return false;
  const normalizedFraudStatus = fraudStatus?.toLowerCase();
  if (normalizedFraudStatus && normalizedFraudStatus !== 'accept') return false;

  const normalizedStatus = transactionStatus?.toLowerCase();
  return normalizedStatus === 'capture' || normalizedStatus === 'settlement';
}

export function midtransAmountMatches(grossAmount: string | undefined, expectedAmount: number) {
  if (!grossAmount || !Number.isSafeInteger(expectedAmount)) return false;
  const amount = Number(grossAmount);
  return Number.isFinite(amount) && amount === expectedAmount;
}

export function isTerminalMidtransFailure(transactionStatus: string | undefined) {
  return ['cancel', 'deny', 'expire', 'failure'].includes(
    String(transactionStatus || '').toLowerCase()
  );
}
