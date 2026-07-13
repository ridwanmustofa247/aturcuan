import crypto from 'crypto';
import { addMonths } from 'date-fns';
import type { SubscriptionPlan } from '@/lib/subscription/types';
import { PLAN_PRICES_IDR } from '@/lib/subscription/types';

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

export type CheckoutInput = {
  orderId: string;
  plan: Exclude<SubscriptionPlan, 'FREE'>;
  companyId: string;
  companyName: string;
  customerEmail: string;
  customerName: string;
};

export async function createSnapTransaction(input: CheckoutInput) {
  const serverKey = getServerKey();
  if (!serverKey) {
    throw new Error('Midtrans belum dikonfigurasi');
  }

  const grossAmount = PLAN_PRICES_IDR[input.plan];
  const payload = {
    transaction_details: {
      order_id: input.orderId,
      gross_amount: grossAmount,
    },
    customer_details: {
      first_name: input.customerName,
      email: input.customerEmail,
    },
    item_details: [
      {
        id: `plan-${input.plan.toLowerCase()}`,
        price: grossAmount,
        quantity: 1,
        name: `AturCuan ${input.plan} — ${input.companyName}`,
      },
    ],
    custom_field1: input.companyId,
    custom_field2: input.plan,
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

  return expected === signature_key;
}

export function isSuccessfulPayment(transactionStatus: string, fraudStatus?: string) {
  if (transactionStatus === 'capture') {
    return fraudStatus === 'accept' || !fraudStatus;
  }
  return transactionStatus === 'settlement';
}

export function nextBillingPeriodEnd(from = new Date()) {
  return addMonths(from, 1);
}

export function buildOrderId(companyId: string, plan: string) {
  const suffix = Date.now().toString(36);
  return `AC-${companyId.slice(0, 8)}-${plan}-${suffix}`.replace(/[^a-zA-Z0-9-]/g, '');
}
