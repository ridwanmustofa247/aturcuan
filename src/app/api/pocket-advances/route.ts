import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import {
  createPocketAdvance,
  getPocketAdvanceRecommendations,
  listPocketAdvances,
  PocketAdvanceError,
} from '@/lib/pocket-advances';
import { canUseConfiguredFeature } from '@/lib/subscription/plan-entitlements';
import { getEffectivePlanForCompany } from '@/lib/subscription/service';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

function errorResponse(error: unknown) {
  if (error instanceof PocketAdvanceError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('Pocket advances API error', error);
  return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
}

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;
    const [advances, recommendations, plan] = await Promise.all([
      listPocketAdvances(companyId),
      getPocketAdvanceRecommendations(companyId),
      getEffectivePlanForCompany(companyId),
    ]);
    const canCreate = await canUseConfiguredFeature(plan, 'pocket_advances');
    return NextResponse.json({ advances, recommendations, canCreate });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({
      write: true,
      feature: 'pocket_advances',
    });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const body = await req.json();
    const advance = await createPocketAdvance({
      companyId,
      userId,
      lenderPocketId: String(body.lenderPocketId || ''),
      borrowerPocketId: String(body.borrowerPocketId || ''),
      amount: Number(body.amount),
      date: body.date,
      reason: typeof body.reason === 'string' ? body.reason : null,
    });
    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'CREATE',
      resourceType: 'POCKET_ADVANCE',
      resourceId: advance.id,
      title: 'Talangan Antar Kantong dibuat',
      description: `${advance.lenderPocketName} → ${advance.borrowerPocketName}`,
      metadata: {
        principalAmount: advance.principalAmount,
        fundingTransferId: advance.fundingTransferId,
      },
    });
    return NextResponse.json(advance, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

