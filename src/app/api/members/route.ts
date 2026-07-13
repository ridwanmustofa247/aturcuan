import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
// @ts-ignore
import bcrypt from 'bcryptjs';
import { requireMemberLimit, subscriptionError } from '@/lib/subscription/enforce';

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const members = await prisma.member.findMany({
      where: { companyId },
      include: {
        user: {
          select: { id: true, name: true, email: true }
        }
      }
    });

    return NextResponse.json(members);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    // Only OWNER or ADMIN can invite
    if ((session.user as any).role !== 'OWNER' && (session.user as any).role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { email, name, role } = body;

    if (!email || !name || !role) {
      return NextResponse.json({ error: 'Data tidak lengkap' }, { status: 400 });
    }

    const memberViolation = await requireMemberLimit(companyId);
    if (memberViolation) return subscriptionError(memberViolation);

    let user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      const hashedPassword = await bcrypt.hash('aturcuan123', 10);
      user = await prisma.user.create({
        data: {
          email,
          name,
          password: hashedPassword,
          emailVerified: new Date(),
        }
      });
    }

    const existingMember = await prisma.member.findUnique({
      where: { userId_companyId: { userId: user.id, companyId } }
    });

    if (existingMember) {
      return NextResponse.json({ error: 'Anggota sudah ada dalam perusahaan ini' }, { status: 400 });
    }

    const member = await prisma.member.create({
      data: {
        userId: user.id,
        companyId,
        role
      },
      include: { user: { select: { id: true, name: true, email: true } } }
    });

    return NextResponse.json(member, { status: 201 });
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
