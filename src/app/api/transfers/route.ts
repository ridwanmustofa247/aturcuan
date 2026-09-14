import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { createAccountTransfer } from '@/lib/transfers';
import { writeWorkspaceActivity } from '@/lib/workspace-activity';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const transfers = await prisma.accountTransfer.findMany({
      where: { companyId },
      include: {
        fromAccount: { select: { id: true, name: true, color: true } },
        toAccount: { select: { id: true, name: true, color: true } },
        fromAllocationCategory: { select: { id: true, name: true, color: true } },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 50,
    });

    return NextResponse.json(transfers);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const body = await req.json();
    const result = await createAccountTransfer({
      companyId,
      userId,
      date: body.date,
      amount: Number(body.amount),
      adminFee: Number(body.adminFee ?? 0),
      description: body.description,
      fromAccountId: body.fromAccountId,
      toAccountId: body.toAccountId,
      fromAllocationCategoryId:
        typeof body.fromAllocationCategoryId === 'string'
          ? body.fromAllocationCategoryId
          : null,
      requireSourcePocket: true,
      recommendationId:
        typeof body.recommendationId === 'string' ? body.recommendationId : null,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, ...(result.code ? { code: result.code } : {}) },
        { status: result.status }
      );
    }
    await writeWorkspaceActivity({
      companyId,
      actorUserId: userId,
      action: 'CREATE',
      resourceType: 'TRANSFER',
      resourceId: result.value.id,
      title: 'Transfer antar rekening dibuat',
      description: result.value.description,
      amount: -(result.value.amount + result.value.adminFee),
      metadata: {
        fromAccountName: result.value.fromAccount?.name,
        fromAllocationCategoryName: result.value.fromAllocationCategory?.name,
        toAccountName: result.value.toAccount?.name,
        adminFee: result.value.adminFee,
      },
    });
    return NextResponse.json(result.value, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
