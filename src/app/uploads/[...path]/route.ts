import { readFile } from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';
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

  const filePath = await resolveExistingUploadFile(urlPath);
  if (!filePath) {
    return new NextResponse('Not Found', { status: 404 });
  }

  const buffer = await readFile(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
