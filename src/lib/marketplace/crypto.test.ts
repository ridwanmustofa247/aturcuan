import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  decryptMarketplaceSecret,
  encryptMarketplaceSecret,
  safeHexEqual,
  sha256,
} from './crypto';

const previousKey = process.env.MARKETPLACE_ENCRYPTION_KEY;

afterEach(() => {
  process.env.MARKETPLACE_ENCRYPTION_KEY = previousKey;
});

describe('marketplace credential encryption', () => {
  it('melakukan roundtrip AES-256-GCM tanpa plaintext di envelope', () => {
    process.env.MARKETPLACE_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    const value = { accessToken: 'access-secret', refreshToken: 'refresh-secret', shopId: '1' };
    const encrypted = encryptMarketplaceSecret(value);
    expect(encrypted).not.toContain('access-secret');
    expect(decryptMarketplaceSecret(encrypted)).toEqual(value);
  });

  it('menolak key dengan panjang tidak valid', () => {
    process.env.MARKETPLACE_ENCRYPTION_KEY = Buffer.from('short').toString('base64');
    expect(() => encryptMarketplaceSecret({ token: 'x' })).toThrow(/32 byte/);
  });

  it('membandingkan digest hex secara aman', () => {
    const digest = sha256('payload');
    expect(safeHexEqual(digest, digest)).toBe(true);
    expect(safeHexEqual(digest, sha256('different'))).toBe(false);
    expect(safeHexEqual(digest, null)).toBe(false);
  });
});
