import { readFile } from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';
import { relativeUploadPathFromUrl, resolveExistingUploadFile } from '@/lib/uploads';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(_req: Request, context: RouteContext) {
  const segments = (await context.params).path || [];
  const urlPath = `/uploads/${segments.join('/')}`;
  const relative = relativeUploadPathFromUrl(urlPath);
  if (!relative) {
    return new NextResponse('Not Found', { status: 404 });
  }

  // Support attachments require ticket-level authorization and are served only
  // through /api/support/attachments/[id].
  if (segments[0] === 'support') {
    return new NextResponse('Not Found', { status: 404 });
  }

  // Signatures are private; logos/avatars stay publicly readable.
  if (segments[0] === 'signatures') {
    const access = await requireCompanyAccess();
    if (!access.ok) {
      return access.response;
    }
    const ownsSignature = await prisma.company.findFirst({
      where: {
        id: access.auth.companyId,
        payslipSignature: urlPath,
      },
      select: { id: true },
    });
    if (!ownsSignature) {
      // Do not reveal whether another workspace owns this private asset.
      return new NextResponse('Not Found', { status: 404 });
    }
  }

  const filePath = await resolveExistingUploadFile(urlPath);
  if (!filePath) {
    return new NextResponse('Not Found', { status: 404 });
  }

  const buffer = await readFile(/*turbopackIgnore: true*/ filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control':
        segments[0] === 'signatures'
          ? 'private, no-store'
          : 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
