import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import {
  PocketAdvanceError,
  repayPocketAdvances,
} from '@/lib/pocket-advances';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const body = await req.json();
    const result = await repayPocketAdvances({
      companyId,
      userId,
      borrowerPocketId: String(body.borrowerPocketId || ''),
      amount: Number(body.amount),
      date: body.date,
      note: typeof body.note === 'string' ? body.note : null,
      requestKey: String(
        body.requestKey || req.headers.get('idempotency-key') || ''
      ),
    });
    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'UPDATE',
      resourceType: 'POCKET_ADVANCE',
      resourceId: result.allocations[0]?.pocketAdvanceId,
      title: 'Pengembalian talangan dicatat',
      description: `${result.allocations.length} talangan diproses FIFO`,
      metadata: {
        allocations: result.allocations,
        paymentIds: result.payments.map((payment) => payment.id),
      },
    });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof PocketAdvanceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Pocket advance repayment failed', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

