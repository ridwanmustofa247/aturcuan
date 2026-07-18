import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { deliverInvoiceEmail } from '@/lib/invoice-email';

type Context = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Context) {
  try {
    const authResult = await requireCompanyAccess({ write: true, feature: 'invoicing' });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const { id } = await params;
    const result = await deliverInvoiceEmail({
      companyId,
      invoiceId: id,
      kind: 'INVOICE',
      idempotencyKey: `invoice-send:${id}`,
    });
    if (!result.sent) {
      return NextResponse.json(
        { error: result.error || 'Gagal mengirim invoice', duplicate: result.duplicate },
        { status: result.statusCode || 502 }
      );
    }
    return NextResponse.json({ ok: true, duplicate: result.duplicate });
  } catch (error) {
    console.error('POST /api/invoices/[id]/send', error);
    return NextResponse.json({ error: 'Gagal mengirim invoice' }, { status: 500 });
  }
}
