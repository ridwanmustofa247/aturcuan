import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { deliverInvoiceEmail } from '@/lib/invoice-email';
import { normalizeIdempotencyKey } from '@/lib/invoices';

type Context = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;
    const body = (await req.json()) as Record<string, unknown>;
    const requestKey = normalizeIdempotencyKey(String(body.idempotencyKey || ''));
    const result = await deliverInvoiceEmail({
      companyId,
      invoiceId: id,
      kind: 'REMINDER',
      idempotencyKey: `manual-reminder:${id}:${requestKey}`,
    });
    if (!result.sent) {
      return NextResponse.json(
        { error: result.error || 'Gagal mengirim pengingat', duplicate: result.duplicate },
        { status: result.statusCode || 502 }
      );
    }
    return NextResponse.json({ ok: true, duplicate: result.duplicate });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal mengirim pengingat';
    console.error('POST /api/invoices/[id]/reminders', error);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
