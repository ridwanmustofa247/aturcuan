import crypto from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSnapTransaction,
  isSuccessfulMidtransPayment,
  isTrustedMidtransRedirectUrl,
  midtransAmountMatches,
  verifyMidtransSignature,
} from './midtrans';
import { buildOrderId } from './common';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function configureMidtrans(production = false) {
  vi.stubEnv('MIDTRANS_SERVER_KEY', 'SB-Mid-server-test');
  vi.stubEnv('MIDTRANS_IS_PRODUCTION', production ? 'true' : 'false');
  vi.stubEnv('NEXTAUTH_URL', 'http://localhost:3000');
}

describe('Midtrans billing gateway', () => {
  it('creates a sandbox Snap transaction from the server-side price snapshot', async () => {
    configureMidtrans();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          token: 'snap-token',
          redirect_url: 'https://app.sandbox.midtrans.com/snap/v4/redirection/token',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      createSnapTransaction({
        orderId: 'AC-company-BASIC-M-order',
        plan: 'BASIC',
        interval: 'monthly',
        companyId: 'company',
        companyName: 'Toko Uji',
        customerEmail: 'owner@example.com',
        customerName: 'Owner Uji',
        amount: 31_000,
      })
    ).resolves.toEqual({
      redirectUrl: 'https://app.sandbox.midtrans.com/snap/v4/redirection/token',
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://app.sandbox.midtrans.com/snap/v1/transactions');
    expect(init.headers).toEqual(
      expect.objectContaining({
        Authorization: `Basic ${Buffer.from('SB-Mid-server-test:').toString('base64')}`,
      })
    );
    expect(JSON.parse(String(init.body))).toEqual(
      expect.objectContaining({
        transaction_details: {
          order_id: 'AC-company-BASIC-M-order',
          gross_amount: 31_000,
        },
        custom_field1: 'company',
        custom_field2: 'BASIC',
        custom_field3: 'monthly',
        expiry: { unit: 'day', duration: 1 },
        page_expiry: { unit: 'day', duration: 1 },
        callbacks: {
          finish:
            'http://localhost:3000/billing?midtrans=return&orderId=AC-company-BASIC-M-order',
        },
      })
    );
  });

  it('keeps generated order IDs unique and within the Midtrans 50-character limit', () => {
    const orderId = buildOrderId(
      '12345678-1234-1234-1234-123456789012',
      'BUSINESS',
      'yearly'
    );

    expect(orderId.length).toBeLessThanOrEqual(50);
    expect(orderId).toMatch(/^AC-12345678-BUSINESS-Y-[a-z0-9]+-[a-f0-9]{8}$/i);
  });

  it('only trusts hosted Snap payment URLs from Midtrans', () => {
    expect(
      isTrustedMidtransRedirectUrl(
        'https://app.sandbox.midtrans.com/snap/v4/redirection/snap-token'
      )
    ).toBe(true);
    expect(
      isTrustedMidtransRedirectUrl('https://app.midtrans.com/snap/v4/redirection/snap-token')
    ).toBe(true);
    expect(
      isTrustedMidtransRedirectUrl('https://app.midtrans.com.evil.example/snap/token')
    ).toBe(false);
    expect(isTrustedMidtransRedirectUrl('javascript:alert(1)')).toBe(false);
  });

  it('verifies the SHA-512 notification signature with the server key', () => {
    configureMidtrans();
    const orderId = 'AC-company-PRO-Y-order';
    const statusCode = '200';
    const grossAmount = '790000.00';
    const signatureKey = crypto
      .createHash('sha512')
      .update(`${orderId}${statusCode}${grossAmount}SB-Mid-server-test`)
      .digest('hex');

    expect(
      verifyMidtransSignature({
        order_id: orderId,
        status_code: statusCode,
        gross_amount: grossAmount,
        signature_key: signatureKey,
      })
    ).toBe(true);
    expect(
      verifyMidtransSignature({
        order_id: orderId,
        status_code: statusCode,
        gross_amount: grossAmount,
        signature_key: `${signatureKey.slice(0, -1)}0`,
      })
    ).toBe(false);
  });

  it('only accepts successful, non-fraudulent, amount-matched payments', () => {
    expect(isSuccessfulMidtransPayment('settlement', 'accept', '200')).toBe(true);
    expect(isSuccessfulMidtransPayment('capture', undefined, '200')).toBe(true);
    expect(isSuccessfulMidtransPayment('capture', 'deny', '200')).toBe(false);
    expect(isSuccessfulMidtransPayment('pending', 'accept', '201')).toBe(false);
    expect(midtransAmountMatches('29000.00', 29_000)).toBe(true);
    expect(midtransAmountMatches('29001.00', 29_000)).toBe(false);
  });
});
