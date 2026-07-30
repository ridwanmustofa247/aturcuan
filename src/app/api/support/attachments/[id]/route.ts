import { NextResponse } from 'next/server';
import { requireAdminPermission } from '@/lib/admin';
import { requireCompanyAccess } from '@/lib/api-auth';
import { prisma } from '@/lib/prisma';
import { readSupportAttachment } from '@/lib/support-attachments';
import { canWorkspaceRoleSeeTicket } from '@/lib/support';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function contentDisposition(filename: string, download: boolean) {
  const safeAscii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename);
  return `${download ? 'attachment' : 'inline'}; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}

type AttachmentRouteContext = { params: Promise<{ id: string }> };

export async function GET(
  _req: Request,
  context: AttachmentRouteContext
) {
  try {
    const { id } = await context.params;
    const attachment = await prisma.supportAttachment.findUnique({
      where: { id },
      include: {
        message: {
          select: {
            ticket: {
              select: { companyId: true, createdById: true },
            },
          },
        },
      },
    });
    if (!attachment) return new NextResponse('Not Found', { status: 404 });

    let authorized = false;
    const admin = await requireAdminPermission('support_tickets.read');
    if (!admin.error) {
      authorized = true;
    } else {
      const access = await requireCompanyAccess();
      if (access.ok) {
        const ticket = attachment.message.ticket;
        authorized =
          ticket.companyId === access.auth.companyId &&
          canWorkspaceRoleSeeTicket(
            access.auth.role,
            access.auth.userId,
            ticket.createdById
          );
      }
    }
    if (!authorized) return new NextResponse('Not Found', { status: 404 });
    const buffer = await readSupportAttachment(attachment.storageKey);
    if (!buffer) return new NextResponse('Not Found', { status: 404 });
    const isPdf = attachment.mimeType === 'application/pdf';
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': attachment.mimeType,
        'Content-Length': String(attachment.sizeBytes),
        'Content-Disposition': contentDisposition(attachment.originalName, isPdf),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    console.error('GET /api/support/attachments/[id]', error);
    return new NextResponse('Not Found', { status: 404 });
  }
}
