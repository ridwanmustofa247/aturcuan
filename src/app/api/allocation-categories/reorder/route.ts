import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { invalidateCompanyData } from '@/lib/cache/company-view-cache';

export async function PUT(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const body = await req.json();
    const ids: string[] = Array.isArray(body?.ids) ? body.ids : [];
    if (ids.length === 0) {
      return NextResponse.json({ error: 'ids wajib diisi' }, { status: 400 });
    }

    const existing = await prisma.allocationCategory.findMany({
      where: { companyId, id: { in: ids } },
      select: { id: true },
    });
    if (existing.length !== ids.length) {
      return NextResponse.json({ error: 'Satu atau lebih kantong tidak valid' }, { status: 400 });
    }

    await prisma.$transaction(
      ids.map((id, index) =>
        prisma.allocationCategory.update({
          where: { id },
          data: { sortOrder: index },
        })
      )
    );

    await invalidateCompanyData(companyId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
