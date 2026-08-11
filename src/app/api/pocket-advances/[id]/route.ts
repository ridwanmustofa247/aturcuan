import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { getPocketAdvance } from '@/lib/pocket-advances';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const authResult = await requireCompanyAccess();
  if (!authResult.ok) return authResult.response;
  const { id } = await params;
  const advance = await getPocketAdvance(authResult.auth.companyId, id);
  if (!advance) {
    return NextResponse.json({ error: 'Talangan tidak ditemukan' }, { status: 404 });
  }
  return NextResponse.json(advance);
}

