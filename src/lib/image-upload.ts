export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

export const IMAGE_MIME_TO_EXT: Record<AllowedImageMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export const MAX_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 12_000;
export const MAX_IMAGE_PIXELS = 25_000_000;

function matchesMagic(buffer: Buffer, bytes: number[], offset = 0) {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((b, i) => buffer[offset + i] === b);
}

/**
 * Detect image type from file magic bytes (not client Content-Type).
 * Returns null if the buffer is not a supported image.
 */
export function detectImageMime(buffer: Buffer): AllowedImageMime | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (matchesMagic(buffer, [0xff, 0xd8, 0xff])) return 'image/jpeg';

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (matchesMagic(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'image/png';
  }

  // GIF87a / GIF89a
  if (
    matchesMagic(buffer, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    matchesMagic(buffer, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return 'image/gif';
  }

  // WEBP: RIFF....WEBP
  if (
    matchesMagic(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    matchesMagic(buffer, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp';
  }

  return null;
}

type ImageDimensions = { width: number; height: number };

function jpegDimensions(buffer: Buffer): ImageDimensions | null {
  let offset = 2;
  const startOfFrame = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);
  while (offset + 4 <= buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (buffer[offset] === 0xff) offset += 1;
    const marker = buffer[offset++];
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null;
    if (startOfFrame.has(marker)) {
      if (segmentLength < 7) return null;
      return {
        height: buffer.readUInt16BE(offset + 3),
        width: buffer.readUInt16BE(offset + 5),
      };
    }
    offset += segmentLength;
  }
  return null;
}

function webpDimensions(buffer: Buffer): ImageDimensions | null {
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString('ascii', offset, offset + 4);
    const chunkLength = buffer.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (chunkLength > buffer.length - data) return null;

    if (type === 'VP8X' && chunkLength >= 10) {
      return {
        width: 1 + buffer.readUIntLE(data + 4, 3),
        height: 1 + buffer.readUIntLE(data + 7, 3),
      };
    }
    if (
      type === 'VP8 ' &&
      chunkLength >= 10 &&
      matchesMagic(buffer, [0x9d, 0x01, 0x2a], data + 3)
    ) {
      return {
        width: buffer.readUInt16LE(data + 6) & 0x3fff,
        height: buffer.readUInt16LE(data + 8) & 0x3fff,
      };
    }
    if (type === 'VP8L' && chunkLength >= 5 && buffer[data] === 0x2f) {
      const b0 = buffer[data + 1];
      const b1 = buffer[data + 2];
      const b2 = buffer[data + 3];
      const b3 = buffer[data + 4];
      return {
        width: 1 + b0 + ((b1 & 0x3f) << 8),
        height: 1 + (b1 >> 6) + (b2 << 2) + ((b3 & 0x0f) << 10),
      };
    }

    offset = data + chunkLength + (chunkLength % 2);
  }
  return null;
}

export function detectImageDimensions(
  buffer: Buffer,
  mime: AllowedImageMime,
): ImageDimensions | null {
  if (mime === 'image/png' && buffer.length >= 24) {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  if (mime === 'image/gif' && buffer.length >= 10) {
    return { width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
  }
  if (mime === 'image/jpeg') return jpegDimensions(buffer);
  if (mime === 'image/webp') return webpDimensions(buffer);
  return null;
}

export type ValidatedImage = {
  mime: AllowedImageMime;
  ext: string;
  buffer: Buffer;
};

/**
 * Validate an uploaded image File by size + magic bytes.
 * Declared MIME is ignored for the final type decision.
 */
export async function validateImageUpload(
  file: File,
  options?: { maxBytes?: number }
): Promise<{ ok: true; image: ValidatedImage } | { ok: false; error: string }> {
  const maxBytes = options?.maxBytes ?? MAX_IMAGE_UPLOAD_BYTES;

  if (file.size <= 0) {
    return { ok: false, error: 'File gambar kosong' };
  }
  if (file.size > maxBytes) {
    return { ok: false, error: `Ukuran gambar maksimal ${Math.round(maxBytes / (1024 * 1024))}MB` };
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const mime = detectImageMime(buffer);
  if (!mime) {
    return {
      ok: false,
      error: 'Format gambar harus JPG, PNG, WEBP, atau GIF yang valid',
    };
  }
  const dimensions = detectImageDimensions(buffer, mime);
  if (!dimensions) {
    return { ok: false, error: 'Struktur file gambar tidak valid' };
  }
  if (
    dimensions.width <= 0 ||
    dimensions.height <= 0 ||
    dimensions.width > MAX_IMAGE_DIMENSION ||
    dimensions.height > MAX_IMAGE_DIMENSION ||
    dimensions.width * dimensions.height > MAX_IMAGE_PIXELS
  ) {
    return {
      ok: false,
      error: 'Dimensi gambar terlalu besar atau tidak valid',
    };
  }

  return {
    ok: true,
    image: {
      mime,
      ext: IMAGE_MIME_TO_EXT[mime],
      buffer,
    },
  };
}
