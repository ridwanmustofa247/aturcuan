import { NextResponse } from 'next/server';
import { isIP } from 'node:net';

/**
 * In-memory rate limiter — fine for a single Node process.
 * Multi-instance / serverless deploys need a shared store (e.g. Redis).
 * TODO: swap Map store for Redis when horizontally scaling.
 */

type Bucket = {
  timestamps: number[];
};

const store = new Map<string, Bucket>();

const CLEANUP_INTERVAL_MS = 60_000;
let lastCleanup = Date.now();

function cleanup(now: number) {
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;
  for (const [key, bucket] of store) {
    if (bucket.timestamps.length === 0) {
      store.delete(key);
    }
  }
}

export type RateLimitConfig = {
  /** Unique scope, e.g. "otp-verify" */
  name: string;
  /** Max attempts within the window */
  limit: number;
  /** Window length in milliseconds */
  windowMs: number;
};

export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
};

/**
 * Fixed-window style limiter (in-memory). Suitable for single-node deploys.
 * Keys should include IP and/or email/userId.
 */
export function checkRateLimit(key: string, config: RateLimitConfig): RateLimitResult {
  const now = Date.now();
  cleanup(now);

  const fullKey = `${config.name}:${key}`;
  const bucket = store.get(fullKey) ?? { timestamps: [] };
  const windowStart = now - config.windowMs;
  bucket.timestamps = bucket.timestamps.filter((t) => t > windowStart);

  if (bucket.timestamps.length >= config.limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + config.windowMs - now) / 1000));
    store.set(fullKey, bucket);
    return { ok: false, remaining: 0, retryAfterSec };
  }

  bucket.timestamps.push(now);
  store.set(fullKey, bucket);
  return {
    ok: true,
    remaining: Math.max(0, config.limit - bucket.timestamps.length),
    retryAfterSec: 0,
  };
}

export function rateLimitResponse(result: RateLimitResult, message?: string) {
  return NextResponse.json(
    {
      error: message || 'Terlalu banyak percobaan. Silakan coba lagi nanti.',
      code: 'RATE_LIMITED',
      retryAfterSec: result.retryAfterSec,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSec),
      },
    }
  );
}

/** Best-effort client IP from common proxy headers. */
export function getClientIp(req: Request): string {
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp && isIP(realIp)) return realIp;
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    // nginx proxy_add_x_forwarded_for appends the actual peer to the right.
    const last = forwarded.split(',').at(-1)?.trim();
    if (last && isIP(last)) return last;
  }
  return 'unknown';
}

/** Enforce one or more rate-limit keys; returns a 429 response if any fails. */
export function enforceRateLimits(
  keys: string[],
  config: RateLimitConfig,
  message?: string
): NextResponse | null {
  for (const key of keys) {
    const result = checkRateLimit(key, config);
    if (!result.ok) return rateLimitResponse(result, message);
  }
  return null;
}

/** Shared presets for auth / OTP surfaces. */
export const RATE_LIMITS = {
  /** Password login / challenge attempts */
  login: { name: 'login', limit: 10, windowMs: 15 * 60 * 1000 } satisfies RateLimitConfig,
  /** Send OTP / reset / verification emails */
  otpSend: { name: 'otp-send', limit: 5, windowMs: 15 * 60 * 1000 } satisfies RateLimitConfig,
  /** Verify OTP / reset codes */
  otpVerify: { name: 'otp-verify', limit: 10, windowMs: 15 * 60 * 1000 } satisfies RateLimitConfig,
  /** Account registration */
  register: { name: 'register', limit: 5, windowMs: 60 * 60 * 1000 } satisfies RateLimitConfig,
} as const;
