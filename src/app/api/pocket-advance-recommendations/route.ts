import { NextResponse } from 'next/server';
import { requireCompanyAccess } from '@/lib/api-auth';
import { getPocketAdvanceRecommendations } from '@/lib/pocket-advances';

export async function GET() {
  const authResult = await requireCompanyAccess();
  if (!authResult.ok) return authResult.response;
  const recommendations = await getPocketAdvanceRecommendations(
    authResult.auth.companyId
  );
  return NextResponse.json(recommendations);
}

