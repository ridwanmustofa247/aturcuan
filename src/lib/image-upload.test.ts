import { describe, expect, it } from 'vitest';
import { detectImageDimensions, detectImageMime } from './image-upload';

describe('image upload inspection', () => {
  it('reads PNG dimensions from the authenticated header fields', () => {
    const png = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
    png.writeUInt32BE(800, 16);
    png.writeUInt32BE(600, 20);
    expect(detectImageMime(png)).toBe('image/png');
    expect(detectImageDimensions(png, 'image/png')).toEqual({ width: 800, height: 600 });
  });

  it('rejects a magic-byte-only JPEG without a valid frame header', () => {
    const fake = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
    expect(detectImageMime(fake)).toBe('image/jpeg');
    expect(detectImageDimensions(fake, 'image/jpeg')).toBeNull();
  });
});
