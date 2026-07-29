import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminPermission } from '@/lib/admin';
import { getCompanyDashboardData } from '@/lib/dashboard-data';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAdminPermission('users.read');
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const companyIdParam = searchParams.get('companyId');

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        members: {
          include: {
            company: {
              select: { id: true, name: true, accountType: true },
            },
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });
    }

    if (user.members.length === 0) {
      return NextResponse.json({
        user: { id: user.id, name: user.name, email: user.email },
        hasWorkspace: false,
        message: 'User belum menyelesaikan onboarding',
      });
    }

    const membership =
      user.members.find((member) => member.companyId === companyIdParam) || user.members[0];

    const dashboard = await getCompanyDashboardData(membership.companyId);

    return NextResponse.json({
      user: { id: user.id, name: user.name, email: user.email },
      hasWorkspace: true,
      membership: {
        role: membership.role,
        companyId: membership.company.id,
        companyName: membership.company.name,
        accountType: membership.company.accountType,
      },
      companies: user.members.map((member) => ({
        companyId: member.company.id,
        companyName: member.company.name,
        accountType: member.company.accountType,
        role: member.role,
      })),
      dashboard,
    });
  } catch (error) {
    console.error('GET /api/admin/users/[id]/dashboard', error);
    return NextResponse.json({ error: 'Gagal memuat ringkasan dashboard' }, { status: 500 });
  }
}
