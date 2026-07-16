export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

export const IMAGE_MIME_TO_EXT: Record<AllowedImageMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export const MAX_IMAGE_UPLOAD_BYTES = 2 * 1024 * 1024;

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

  return {
    ok: true,
    image: {
      mime,
      ext: IMAGE_MIME_TO_EXT[mime],
      buffer,
    },
  };
}
