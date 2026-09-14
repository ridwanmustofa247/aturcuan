import { NextResponse } from 'next/server';
import { requireSensitiveAccessForUser } from '@/lib/two-factor';
import { requireCompanyAccess } from '@/lib/api-auth';
import { deleteAccountTransfer } from '@/lib/transfers';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

export async function DELETE(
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

    const result = await deleteAccountTransfer(companyId, id);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      );
    }

    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'DELETE',
      resourceType: 'TRANSFER',
      resourceId: result.value.id,
      title: 'Transfer antar rekening dihapus',
      description: result.value.description,
      amount: -(result.value.amount + result.value.adminFee),
      metadata: {
        fromAccountName: result.value.fromAccount.name,
        fromAllocationCategoryName: result.value.fromAllocationCategory?.name,
        toAccountName: result.value.toAccount.name,
        adminFee: result.value.adminFee,
        snapshot: {
          version: 1,
          id: result.value.id,
          date: result.value.date.toISOString(),
          amount: result.value.amount,
          adminFee: result.value.adminFee,
          description: result.value.description,
          fromAccountId: result.value.fromAccountId,
          fromAllocationCategoryId: result.value.fromAllocationCategoryId,
          toAccountId: result.value.toAccountId,
          companyId: result.value.companyId,
          createdById: result.value.createdById,
          purpose: result.value.purpose,
          recommendationId: result.value.recommendationId,
          recommendationAmount: result.value.recommendationAmount,
          recommendationDetails: result.value.recommendationDetails,
          createdAt: result.value.createdAt.toISOString(),
        },
      },
    });
    return NextResponse.json({ message: 'Transfer berhasil dihapus' });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
