import crypto from 'crypto';
import { addMonths, addYears } from 'date-fns';
import type { BillingInterval, SubscriptionPlan } from '@/lib/subscription/types';
import { planPriceIdr } from '@/lib/subscription/types';
import { timingSafeEqualString } from '@/lib/security-tokens';

const SNAP_SANDBOX = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
const SNAP_PRODUCTION = 'https://app.midtrans.com/snap/v1/transactions';

function getServerKey() {
  return process.env.MIDTRANS_SERVER_KEY || '';
}

function getClientKey() {
  return process.env.MIDTRANS_CLIENT_KEY || '';
}

function isProduction() {
  return process.env.MIDTRANS_IS_PRODUCTION === 'true';
}

function snapUrl() {
  return isProduction() ? SNAP_PRODUCTION : SNAP_SANDBOX;
}

export function isMidtransConfigured() {
  return Boolean(getServerKey() && getClientKey());
}

export function getMidtransClientKey() {
  return getClientKey();
}

export function normalizeBillingInterval(value: unknown): BillingInterval {
  return value === 'yearly' ? 'yearly' : 'monthly';
}

export type CheckoutInput = {
  orderId: string;
  plan: Exclude<SubscriptionPlan, 'FREE'>;
  interval: BillingInterval;
  companyId: string;
  companyName: string;
  customerEmail: string;
  customerName: string;
};

function truncateMidtransText(value: string, max: number) {
  const cleaned = value.replace(/[^\w\s./&()-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= max) return cleaned;
  return cleaned.slice(0, max - 1).trimEnd() + '…';
}

export async function createSnapTransaction(input: CheckoutInput) {
  const serverKey = getServerKey();
  if (!serverKey) {
    throw new Error('Midtrans belum dikonfigurasi');
  }

  const grossAmount = planPriceIdr(input.plan, input.interval);
  const periodLabel = input.interval === 'yearly' ? 'Tahunan' : 'Bulanan';
  // Midtrans item name max 50 chars — keep short to avoid silent create failures.
  const itemName = truncateMidtransText(
    `AturCuan ${input.plan} ${periodLabel}`,
    50
  );
  const payload = {
    transaction_details: {
      order_id: input.orderId,
      gross_amount: grossAmount,
    },
    customer_details: {
      first_name: truncateMidtransText(input.customerName || 'Customer', 50),
      email: input.customerEmail || undefined,
    },
    item_details: [
      {
        id: `plan-${input.plan.toLowerCase()}-${input.interval}`.slice(0, 50),
        price: grossAmount,
        quantity: 1,
        name: itemName,
      },
    ],
    custom_field1: input.companyId,
    custom_field2: input.plan,
    custom_field3: input.interval,
  };

  const auth = Buffer.from(`${serverKey}:`).toString('base64');
  const res = await fetch(snapUrl(), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error_messages?.join(', ') || data.status_message || 'Gagal membuat transaksi Midtrans');
  }

  return {
    token: data.token as string,
    redirectUrl: data.redirect_url as string | undefined,
  };
}

export function verifyMidtransSignature(body: Record<string, string>) {
  const serverKey = getServerKey();
  if (!serverKey) return false;

  const { order_id, status_code, gross_amount, signature_key } = body;
  if (!order_id || !status_code || !gross_amount || !signature_key) return false;

  const expected = crypto
    .createHash('sha512')
    .update(`${order_id}${status_code}${gross_amount}${serverKey}`)
    .digest('hex');

  return timingSafeEqualString(expected, signature_key);
}

export function isSuccessfulPayment(transactionStatus: string, fraudStatus?: string) {
  if (transactionStatus === 'capture') {
    return fraudStatus === 'accept' || !fraudStatus;
  }
  return transactionStatus === 'settlement';
}

export function nextBillingPeriodEnd(from = new Date(), interval: BillingInterval = 'monthly') {
  return interval === 'yearly' ? addYears(from, 1) : addMonths(from, 1);
}

export function buildOrderId(
  companyId: string,
  plan: string,
  interval: BillingInterval = 'monthly'
) {
  const suffix = Date.now().toString(36);
  const intervalTag = interval === 'yearly' ? 'Y' : 'M';
  return `AC-${companyId.slice(0, 8)}-${plan}-${intervalTag}-${suffix}`.replace(
    /[^a-zA-Z0-9-]/g,
    ''
  );
}

export function parseIntervalFromOrderId(orderId: string): BillingInterval {
  return /-(Y|yearly)-/i.test(orderId) ? 'yearly' : 'monthly';
}
