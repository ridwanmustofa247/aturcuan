import { describe, expect, it } from 'vitest';
import {
  MAX_SUPPORT_ATTACHMENTS,
  resolveSupportAttachment,
  validateSupportAttachments,
} from './support-attachments';

function validPng() {
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
  png.writeUInt32BE(800, 16);
  png.writeUInt32BE(600, 20);
  return png;
}

describe('support attachments', () => {
  it('accepts valid screenshot bytes even when the client MIME is unreliable', async () => {
    const file = new File([validPng()], 'screenshot.png', { type: 'text/plain' });
    const [result] = await validateSupportAttachments([file]);
    expect(result.mimeType).toBe('image/png');
    expect(result.originalName).toBe('screenshot.png');
  });

  it('accepts a structurally complete PDF and ignores a forged filename', async () => {
    const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const file = new File([pdf], 'bukti.jpg', { type: 'image/jpeg' });
    const [result] = await validateSupportAttachments([file]);
    expect(result.mimeType).toBe('application/pdf');
  });

  it('rejects forged or incomplete files', async () => {
    const fake = new File([Buffer.from('%PDF-1.7\nnot-finished')], 'bukti.pdf', {
      type: 'application/pdf',
    });
    await expect(validateSupportAttachments([fake])).rejects.toThrow(
      'JPG, PNG, WEBP, atau PDF'
    );
  });

  it('rejects more than three attachments', async () => {
    const files = Array.from(
      { length: MAX_SUPPORT_ATTACHMENTS + 1 },
      (_, index) => new File([validPng()], `screen-${index}.png`)
    );
    await expect(validateSupportAttachments(files)).rejects.toThrow('Maksimal 3');
  });

  it('does not resolve storage keys that escape the private root', async () => {
    await expect(resolveSupportAttachment('../schema.prisma')).resolves.toBeNull();
  });
});

