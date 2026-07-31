import { createSign } from 'crypto';
import { SignJWT, importPKCS8 } from 'jose';
import { prisma } from '@/lib/prisma';
import { getOwnerEntitlementSubscription, syncOwnerEntitlementToOwnedWorkspaces } from '@/lib/subscription/service';
import { resolveEffectivePlan } from '@/lib/subscription/trial';
import { invalidateCompanySubscription } from '@/lib/cache/company-view-cache';
import type { SubscriptionPlan } from '@/lib/subscription/types';
import { verifyAppleTransactionJws } from '@/lib/billing/apple-verification';

export type StoreSource = 'APPLE_APP_STORE' | 'GOOGLE_PLAY';
export type VerifiedStorePurchase = {
  source: StoreSource;
  externalId: string;
  originalTransactionId?: string | null;
  productId: string;
  plan: Exclude<SubscriptionPlan, 'FREE'>;
  status: 'ACTIVE' | 'CANCELED' | 'EXPIRED' | 'PENDING' | 'REFUNDED';
  expiresAt: Date | null;
  autoRenews: boolean;
  environment?: string | null;
  payload: Record<string, unknown>;
};

const PLAN_RANK: Record<SubscriptionPlan, number> = {
  FREE: 0,
  BASIC: 1,
  PRO: 2,
  BUSINESS: 3,
};

function configuredProductMap(): Record<string, Exclude<SubscriptionPlan, 'FREE'>> {
  const fallback: Record<string, Exclude<SubscriptionPlan, 'FREE'>> = {
    'aturcuan.basic.monthly': 'BASIC',
    'aturcuan.basic.yearly': 'BASIC',
    'aturcuan.pro.monthly': 'PRO',
    'aturcuan.pro.yearly': 'PRO',
    'aturcuan.business.monthly': 'BUSINESS',
    'aturcuan.business.yearly': 'BUSINESS',
  };
  const raw = process.env.MOBILE_IAP_PRODUCT_MAP;
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const map: Record<string, Exclude<SubscriptionPlan, 'FREE'>> = {};
    for (const [productId, plan] of Object.entries(parsed)) {
      if (plan === 'BASIC' || plan === 'PRO' || plan === 'BUSINESS') map[productId] = plan;
    }
    return Object.keys(map).length ? map : fallback;
  } catch {
    return fallback;
  }
}

function planForProduct(productId: string) {
  return configuredProductMap()[productId] ?? null;
}

function appleApiBase(environment?: string | null) {
  return environment === 'Sandbox'
    ? 'https://api.storekit-sandbox.itunes.apple.com'
    : 'https://api.storekit.itunes.apple.com';
}

async function appleServerToken() {
  const issuer = process.env.APPLE_APP_STORE_ISSUER_ID;
  const keyId = process.env.APPLE_APP_STORE_KEY_ID;
  const privateKey = process.env.APPLE_APP_STORE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!issuer || !keyId || !privateKey) return null;
  const key = await importPKCS8(privateKey, 'ES256');
  return new SignJWT({ bid: process.env.APPLE_IOS_BUNDLE_ID || process.env.EXPO_PUBLIC_IOS_BUNDLE_ID })
    .setProtectedHeader({ alg: 'ES256', kid: keyId, typ: 'JWT' })
    .setIssuer(issuer)
    .setAudience('appstoreconnect-v1')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

async function appleTransaction(transactionId: string, environment?: string | null) {
  const token = await appleServerToken();
  if (!token) throw new Error('Apple App Store Server API belum dikonfigurasi');
  const response = await fetch(
    `${appleApiBase(environment)}/inApps/v1/transactions/${encodeURIComponent(transactionId)}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
  );
  if (!response.ok) throw new Error('Apple tidak dapat memverifikasi transaksi');
  const body = (await response.json()) as { signedTransactionInfo?: string };
  if (!body.signedTransactionInfo) throw new Error('Respons transaksi Apple tidak lengkap');
  return verifyAppleTransactionJws(body.signedTransactionInfo);
}

function googleServiceAccount() {
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { client_email?: string; private_key?: string };
  } catch {
    return null;
  }
}

function base64Url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url');
}

async function googleAccessToken() {
  const account = googleServiceAccount();
  if (!account?.client_email || !account.private_key) {
    throw new Error('Google Play Developer API belum dikonfigurasi');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/androidpublisher',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 300,
    }),
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${payload}`);
  signer.end();
  const signature = signer.sign(account.private_key.replace(/\\n/g, '\n')).toString('base64url');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${payload}.${signature}`,
    }),
    cache: 'no-store',
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string };
  if (!response.ok || !body.access_token) throw new Error('Google tidak dapat menerbitkan akses verifikasi');
  return body.access_token;
}

async function googleSubscription(purchaseToken: string, packageName: string) {
  const accessToken = await googleAccessToken();
  const response = await fetch(
    `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(packageName)}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' },
  );
  if (!response.ok) throw new Error('Google tidak dapat memverifikasi pembelian');
  return (await response.json()) as Record<string, unknown>;
}

export async function verifyStorePurchase(input: {
  source: StoreSource;
  transactionId?: string;
  purchaseToken?: string;
  packageName?: string;
  environment?: string | null;
}): Promise<VerifiedStorePurchase> {
  if (input.source === 'APPLE_APP_STORE') {
    if (!input.transactionId) throw new Error('ID transaksi Apple wajib diisi');
    const data = await appleTransaction(input.transactionId, input.environment);
    const productId = typeof data.productId === 'string' ? data.productId : '';
    const plan = planForProduct(productId);
    if (!plan) throw new Error('Produk Apple tidak terdaftar sebagai paket AturCuan');
    const expiresAt = typeof data.expiresDate === 'number' ? new Date(data.expiresDate) : null;
    const revoked = Boolean(data.revocationDate);
    const expired = Boolean(expiresAt && expiresAt <= new Date());
    return {
      source: input.source,
      externalId: `apple:${String(data.originalTransactionId || data.transactionId || input.transactionId)}`,
      originalTransactionId: typeof data.originalTransactionId === 'string' ? data.originalTransactionId : null,
      productId,
      plan,
      status: revoked ? 'REFUNDED' : expired ? 'EXPIRED' : 'ACTIVE',
      expiresAt,
      autoRenews: !revoked && !expired,
      environment: typeof data.environment === 'string' ? data.environment : input.environment || null,
      payload: { ...data },
    };
  }

  const packageName = input.packageName || process.env.GOOGLE_PLAY_PACKAGE_NAME;
  if (!input.purchaseToken || !packageName) throw new Error('Token dan package Android wajib diisi');
  const data = await googleSubscription(input.purchaseToken, packageName);
  const line = Array.isArray(data.lineItems) ? data.lineItems[0] as Record<string, unknown> | undefined : undefined;
  const productId = typeof line?.productId === 'string' ? line.productId : '';
  const plan = planForProduct(productId);
  if (!plan) throw new Error('Produk Google Play tidak terdaftar sebagai paket AturCuan');
  const expiresAt = typeof line?.expiryTime === 'string' ? new Date(line.expiryTime) : null;
  const rawState = String(data.subscriptionState || '');
  const expired = Boolean(expiresAt && expiresAt <= new Date());
  const status = rawState.includes('PENDING')
    ? 'PENDING'
    : rawState.includes('CANCELED')
      ? 'CANCELED'
      : rawState.includes('EXPIRED') || expired
        ? 'EXPIRED'
        : 'ACTIVE';
  return {
    source: input.source,
    externalId: `google:${input.purchaseToken}`,
    originalTransactionId: typeof data.linkedPurchaseToken === 'string' ? data.linkedPurchaseToken : null,
    productId,
    plan,
    status,
    expiresAt,
    autoRenews: status === 'ACTIVE',
    environment: null,
    payload: data,
  };
}

export async function recordStoreEntitlement(input: {
  ownerUserId: string;
  companyId: string;
  purchase: VerifiedStorePurchase;
}) {
  // A store transaction is bound to the first authenticated AturCuan owner that
  // restores it. Never let another account overwrite that attribution.
  const existing = await prisma.billingEntitlement.findUnique({
    where: { externalId: input.purchase.externalId },
    select: { ownerUserId: true },
  });
  if (existing && existing.ownerUserId !== input.ownerUserId) {
    throw new Error('Pembelian ini sudah terhubung ke akun AturCuan lain');
  }

  const entitlement = await prisma.billingEntitlement.upsert({
    where: { externalId: input.purchase.externalId },
    create: {
      ownerUserId: input.ownerUserId,
      companyId: input.companyId,
      source: input.purchase.source,
      externalId: input.purchase.externalId,
      originalTransactionId: input.purchase.originalTransactionId,
      productId: input.purchase.productId,
      plan: input.purchase.plan,
      status: input.purchase.status,
      expiresAt: input.purchase.expiresAt,
      autoRenews: input.purchase.autoRenews,
      environment: input.purchase.environment,
      payloadJson: JSON.stringify(input.purchase.payload),
    },
    update: {
      plan: input.purchase.plan,
      status: input.purchase.status,
      expiresAt: input.purchase.expiresAt,
      autoRenews: input.purchase.autoRenews,
      environment: input.purchase.environment,
      payloadJson: JSON.stringify(input.purchase.payload),
    },
  });
  // Protect against the narrow race where two accounts attempt an initial
  // restore at the same time and the database chooses the other creator.
  if (entitlement.ownerUserId !== input.ownerUserId) {
    throw new Error('Pembelian ini sudah terhubung ke akun AturCuan lain');
  }
  await reconcileStoreEntitlements(input.ownerUserId, input.companyId);
  return entitlement;
}

export async function reconcileStoreEntitlements(ownerUserId: string, billingCompanyId: string) {
  const now = new Date();
  const storeEntitlements = await prisma.billingEntitlement.findMany({
    where: {
      ownerUserId,
      status: { in: ['ACTIVE', 'CANCELED'] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    orderBy: { updatedAt: 'desc' },
  });
  const bestStore = storeEntitlements.reduce<(typeof storeEntitlements)[number] | null>((best, item) => {
    if (!best || PLAN_RANK[item.plan as SubscriptionPlan] > PLAN_RANK[best.plan as SubscriptionPlan]) return item;
    return best;
  }, null);

  const legacy = await getOwnerEntitlementSubscription(ownerUserId);
  const legacyPlan = legacy ? resolveEffectivePlan(legacy) : 'FREE';
  const storePlan = bestStore ? (bestStore.plan as SubscriptionPlan) : 'FREE';
  const shouldApplyStore = bestStore && PLAN_RANK[storePlan] >= PLAN_RANK[legacyPlan];
  if (!shouldApplyStore) return legacy;

  const status = bestStore.status === 'CANCELED' ? 'CANCELED' : 'ACTIVE';
  await syncOwnerEntitlementToOwnedWorkspaces(
    ownerUserId,
    {
      plan: storePlan,
      status,
      currentPeriodEnd: bestStore.expiresAt,
      trialEndsAt: null,
      trialUsedAt: null,
    },
    { billingCompanyId },
  );
  await prisma.subscription.update({
    where: { companyId: billingCompanyId },
    data: { provider: bestStore.source.toLowerCase(), providerSubId: bestStore.externalId },
  });
  await invalidateCompanySubscription([billingCompanyId]);
  return bestStore;
}

export async function recordBillingWebhookEvent(source: StoreSource, eventId: string, payload: unknown) {
  const existing = await prisma.billingWebhookEvent.findUnique({
    where: { source_eventId: { source, eventId } },
    select: { processedAt: true },
  });
  if (existing?.processedAt) return false;
  if (existing) return true;
  try {
    await prisma.billingWebhookEvent.create({ data: { source, eventId, payloadJson: JSON.stringify(payload) } });
    return true;
  } catch {
    // A concurrent delivery may have inserted the ledger row. It is safe for
    // both deliveries to re-run the store lookup and entitlement upsert.
    return true;
  }
}

export async function markBillingWebhookProcessed(source: StoreSource, eventId: string) {
  await prisma.billingWebhookEvent.update({
    where: { source_eventId: { source, eventId } },
    data: { processedAt: new Date() },
  });
}

/** Reconciliation validates the receipt again at its issuing store. */
export async function reconcileStorePurchase(entitlementId: string) {
  const entitlement = await prisma.billingEntitlement.findUnique({ where: { id: entitlementId } });
  if (!entitlement || (entitlement.source !== 'APPLE_APP_STORE' && entitlement.source !== 'GOOGLE_PLAY')) {
    return null;
  }
  const purchase = await verifyStorePurchase(
    entitlement.source === 'APPLE_APP_STORE'
      ? {
          source: 'APPLE_APP_STORE',
          transactionId: entitlement.originalTransactionId || entitlement.externalId.replace(/^apple:/, ''),
          environment: entitlement.environment,
        }
      : {
          source: 'GOOGLE_PLAY',
          purchaseToken: entitlement.externalId.replace(/^google:/, ''),
        },
  );
  return recordStoreEntitlement({
    ownerUserId: entitlement.ownerUserId,
    companyId: entitlement.companyId,
    purchase,
  });
}
