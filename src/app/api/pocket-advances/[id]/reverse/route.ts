import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import {
  PocketAdvanceError,
  reversePocketAdvance,
} from '@/lib/pocket-advances';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;
    const sensitiveBlock = await requireSensitiveAccessForUser(userId, authResult.auth.session);
    if (sensitiveBlock) return sensitiveBlock;
    const { id } = await params;
    const advance = await reversePocketAdvance({
      companyId,
      userId,
      pocketAdvanceId: id,
    });
    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'REVERSE',
      resourceType: 'POCKET_ADVANCE',
      resourceId: advance.id,
      title: 'Talangan direversal',
      description: `${advance.borrowerPocketName} → ${advance.lenderPocketName}`,
      metadata: { principalAmount: advance.principalAmount },
    });
    return NextResponse.json(advance);
  } catch (error) {
    if (error instanceof PocketAdvanceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    console.error('Reverse pocket advance failed', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

