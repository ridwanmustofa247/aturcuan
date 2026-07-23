const fs = require('fs');

function patch(file, old, neu, label) {
  let s = fs.readFileSync(file, 'utf8');
  if (!s.includes(old)) {
    console.error('FAIL', label || file, '- old not found');
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(file, s.replace(old, neu));
  console.log('OK', label || file);
}

// midtrans
patch(
  'src/lib/billing/midtrans.ts',
  `import crypto from 'crypto';
import { addMonths, addYears } from 'date-fns';
import type { BillingInterval, SubscriptionPlan } from '@/lib/subscription/types';
import { planPriceIdr } from '@/lib/subscription/types';`,
  `import crypto from 'crypto';
import { addMonths, addYears } from 'date-fns';
import type { BillingInterval, SubscriptionPlan } from '@/lib/subscription/types';
import { planPriceIdr } from '@/lib/subscription/types';
import { timingSafeEqualString } from '@/lib/security-tokens';`,
  'midtrans import'
);

patch(
  'src/lib/billing/midtrans.ts',
  `  return expected === signature_key;
}`,
  `  return timingSafeEqualString(expected, signature_key);
}`,
  'midtrans timingSafe'
);

// pwa handoff TTL
patch(
  'src/lib/pwa-handoff.ts',
  'const HANDOFF_TTL_MS = 15 * 60 * 1000;',
  'const HANDOFF_TTL_MS = 2 * 60 * 1000;',
  'handoff TTL'
);

// auth pwa twoFactorVerified
patch(
  'src/lib/auth.ts',
  `        return {
          ...sessionUser,
          twoFactorEnabled: Boolean(dbUser.twoFactorEnabled),
          // Browser already completed 2FA for this session transfer.
          twoFactorVerified: true,
          sensitiveUntil: dbUser.twoFactorSensitiveUntil?.toISOString() ?? getSensitiveUntilISO(),
        };`,
  `        return {
          ...sessionUser,
          twoFactorEnabled: Boolean(dbUser.twoFactorEnabled),
          twoFactorVerified:
            !dbUser.twoFactorEnabled || Boolean(dbUser.twoFactorVerifiedAt),
          sensitiveUntil: dbUser.twoFactorSensitiveUntil?.toISOString() ?? getSensitiveUntilISO(),
        };`,
  'pwa handoff 2fa'
);

// auth credentials email lowercase
patch(
  'src/lib/auth.ts',
  `        const user = await prisma.user.findUnique({
          where: { email: credentials.email },`,
  `        const user = await prisma.user.findUnique({
          where: { email: emailKey },`,
  'login emailKey'
);

// rate-limit header
patch(
  'src/lib/rate-limit.ts',
  `import { NextResponse } from 'next/server';

type Bucket = {`,
  `import { NextResponse } from 'next/server';

/**
 * In-memory rate limiter — fine for a single Node process.
 * Multi-instance / serverless deploys need a shared store (e.g. Redis).
 * TODO: swap Map store for Redis when horizontally scaling.
 */

type Bucket = {`,
  'rate-limit comment'
);

// CSP
patch(
  'next.config.ts',
  `"script-src 'self' 'unsafe-inline' 'unsafe-eval' https://app.midtrans.com https://app.sandbox.midtrans.com",`,
  `"script-src 'self' 'unsafe-inline' https://app.midtrans.com https://app.sandbox.midtrans.com",`,
  'csp unsafe-eval'
);

// .env.example
patch(
  '.env.example',
  `# Webhook callback URL: https://your-domain/api/whatsapp/webhook`,
  `# Webhook callback URL: https://your-domain/api/whatsapp/webhook
# LOCAL ONLY — set to 1 to skip X-Hub-Signature-256 checks (never in production)
# WHATSAPP_SKIP_SIGNATURE=1`,
  'env skip signature'
);

console.log('done');
