import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getCompanySetupStatus, setCompanyTutorialStep } from '@/lib/allocation-pockets';
import { isTutorialStep, type TutorialStep } from '@/lib/tutorial';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;
    const status = await getCompanySetupStatus(companyId);
    return NextResponse.json(status);
  } catch (error) {
    console.error('GET /api/setup', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/** Advance or skip soft tutorial after hard setup is complete. */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as { companyId?: string }).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as { companyId: string }).companyId;
    const status = await getCompanySetupStatus(companyId);
    if (!status.isComplete) {
      return NextResponse.json(
        { error: 'Selesaikan setup rekening & kantong dulu' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const stepRaw = body.step;
    if (!isTutorialStep(stepRaw) || stepRaw === 'SETUP') {
      return NextResponse.json({ error: 'Langkah tutorial tidak valid' }, { status: 400 });
    }

    const step = stepRaw as TutorialStep;
    const updated = await setCompanyTutorialStep(companyId, step);
    return NextResponse.json({
      ...status,
      tutorialStep: updated.tutorialStep,
    });
  } catch (error) {
    console.error('POST /api/setup', error);
    return NextResponse.json({ error: 'Gagal memperbarui tutorial' }, { status: 500 });
  }
}
