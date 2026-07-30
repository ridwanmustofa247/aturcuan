import { config as loadEnv } from 'dotenv';

loadEnv({ path: '.env' });

if (process.env.MIDTRANS_IS_PRODUCTION === 'true') {
  throw new Error('Refusing to create an onboarding example with production credentials.');
}

const serverKey = process.env.MIDTRANS_SERVER_KEY;
if (!serverKey) {
  throw new Error('MIDTRANS_SERVER_KEY is not configured.');
}

const orderId = `AC-DOCS-PRO-M-${Date.now().toString(36)}`;
const payload = {
  transaction_details: {
    order_id: orderId,
    gross_amount: 79_000,
  },
  customer_details: {
    first_name: 'Tim AturCuan',
    email: 'support@aturcuan.com',
  },
  item_details: [
    {
      id: 'plan-pro-monthly',
      price: 79_000,
      quantity: 1,
      name: 'AturCuan Pro Bulanan',
    },
  ],
  custom_field1: 'Dokumentasi onboarding',
  custom_field2: 'PRO',
  custom_field3: 'monthly',
};

const response = await fetch('https://app.sandbox.midtrans.com/snap/v1/transactions', {
  method: 'POST',
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`,
  },
  body: JSON.stringify(payload),
});

const result = await response.json().catch(() => ({}));
if (!response.ok) {
  const detail =
    result.status_message ||
    (Array.isArray(result.error_messages) ? result.error_messages.join(', ') : '') ||
    `HTTP ${response.status}`;
  throw new Error(`Midtrans Sandbox rejected the example transaction: ${detail}`);
}

console.log(
  JSON.stringify({
    orderId,
    redirectUrl: result.redirect_url,
  })
);
