import crypto from 'crypto';
import { readFile } from 'fs/promises';
import path from 'path';
import { detectImageDimensions, detectImageMime } from '@/lib/image-upload';
import {
  removeUploadByUrl,
  resolveExistingUploadFile,
  saveUpload,
} from '@/lib/uploads';

export const MAX_SUPPORT_ATTACHMENTS = 3;
export const MAX_SUPPORT_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_SUPPORT_PDF_BYTES = 5 * 1024 * 1024;
export const MAX_SUPPORT_TOTAL_BYTES = 10 * 1024 * 1024;

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export type ValidatedSupportAttachment = {
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  buffer: Buffer;
};

export type StoredSupportAttachment = Omit<ValidatedSupportAttachment, 'buffer' | 'extension'> & {
  storageKey: string;
};

function safeDisplayName(value: string) {
  const base = path.basename(value || 'lampiran').replace(/[\u0000-\u001f\u007f]/g, '');
  return base.slice(0, 180) || 'lampiran';
}

function isPdf(buffer: Buffer) {
  if (buffer.length < 8 || buffer.subarray(0, 5).toString('ascii') !== '%PDF-') return false;
  const tail = buffer.subarray(Math.max(0, buffer.length - 2048)).toString('latin1');
  return tail.includes('%%EOF');
}

async function validateOne(file: File): Promise<ValidatedSupportAttachment> {
  if (file.size <= 0) throw new Error('Lampiran tidak boleh kosong');
  const buffer = Buffer.from(await file.arrayBuffer());
  const imageMime = detectImageMime(buffer);
  if (imageMime && ALLOWED_IMAGE_MIMES.has(imageMime)) {
    if (buffer.length > MAX_SUPPORT_IMAGE_BYTES) {
      throw new Error('Ukuran gambar maksimal 2 MB');
    }
    const dimensions = detectImageDimensions(buffer, imageMime);
    if (!dimensions) throw new Error('Struktur gambar tidak valid');
    return {
      originalName: safeDisplayName(file.name),
      mimeType: imageMime,
      extension: EXT_BY_MIME[imageMime],
      sizeBytes: buffer.length,
      buffer,
    };
  }
  if (isPdf(buffer)) {
    if (buffer.length > MAX_SUPPORT_PDF_BYTES) {
      throw new Error('Ukuran PDF maksimal 5 MB');
    }
    return {
      originalName: safeDisplayName(file.name),
      mimeType: 'application/pdf',
      extension: 'pdf',
      sizeBytes: buffer.length,
      buffer,
    };
  }
  throw new Error('Lampiran harus berupa JPG, PNG, WEBP, atau PDF yang valid');
}

export async function validateSupportAttachments(files: File[]) {
  if (files.length > MAX_SUPPORT_ATTACHMENTS) {
    throw new Error(`Maksimal ${MAX_SUPPORT_ATTACHMENTS} lampiran per pesan`);
  }
  const validated = await Promise.all(files.map(validateOne));
  const total = validated.reduce((sum, item) => sum + item.sizeBytes, 0);
  if (total > MAX_SUPPORT_TOTAL_BYTES) {
    throw new Error('Total ukuran lampiran maksimal 10 MB');
  }
  return validated;
}

export async function saveSupportAttachments(
  ticketId: string,
  messageId: string,
  attachments: ValidatedSupportAttachment[]
): Promise<StoredSupportAttachment[]> {
  const stored: StoredSupportAttachment[] = [];
  try {
    for (const item of attachments) {
      const filename = `${ticketId}-${messageId}-${crypto.randomUUID()}.${item.extension}`;
      const storageKey = await saveUpload('support', filename, item.buffer);
      stored.push({
        storageKey,
        originalName: item.originalName,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
      });
    }
    return stored;
  } catch (error) {
    await cleanupSupportAttachments(stored.map(({ storageKey }) => storageKey));
    throw error;
  }
}

export async function cleanupSupportAttachments(storageKeys: string[]) {
  await Promise.all(storageKeys.map((storageKey) => removeUploadByUrl(storageKey)));
}

export async function resolveSupportAttachment(storageKey: string) {
  if (!storageKey.startsWith('/uploads/support/')) return null;
  return resolveExistingUploadFile(storageKey);
}

export async function readSupportAttachment(storageKey: string) {
  const filePath = await resolveSupportAttachment(storageKey);
  return filePath ? readFile(/*turbopackIgnore: true*/ filePath) : null;
}
