import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const VERSION = 'v1';

function encryptionKey() {
  const configured = process.env.MARKETPLACE_ENCRYPTION_KEY;
  if (!configured) {
    throw new Error('MARKETPLACE_ENCRYPTION_KEY belum dikonfigurasi');
  }

  const decoded = Buffer.from(configured, 'base64');
  if (decoded.length !== 32) {
    throw new Error('MARKETPLACE_ENCRYPTION_KEY harus berupa base64 dari 32 byte');
  }
  return decoded;
}

export function encryptMarketplaceSecret(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptMarketplaceSecret<T>(envelope: string): T {
  const [version, ivPart, tagPart, ciphertextPart] = envelope.split('.');
  if (version !== VERSION || !ivPart || !tagPart || !ciphertextPart) {
    throw new Error('Format credential marketplace tidak valid');
  }

  const decipher = createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(ivPart, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertextPart, 'base64url')),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString('utf8')) as T;
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function safeHexEqual(expected: string, actual: string | null): boolean {
  if (!actual || !/^[a-f0-9]+$/i.test(expected) || !/^[a-f0-9]+$/i.test(actual)) return false;
  const left = Buffer.from(expected, 'hex');
  const right = Buffer.from(actual, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}
