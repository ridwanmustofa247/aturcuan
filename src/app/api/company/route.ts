import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { mkdir, writeFile, unlink } from 'fs/promises';
import path from 'path';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';

const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const MAX_SIZE = 2 * 1024 * 1024; // 2MB

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;

    const company = await prisma.company.findUnique({
      where: { id: companyId },
    });

    return NextResponse.json(company);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !(session.user as any).companyId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = (session.user as any).companyId;
    const role = (session.user as any).role;
    if (role !== 'OWNER' && role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const contentType = req.headers.get('content-type') || '';
    let name: string | undefined;
    let address: string | null | undefined;
    let phone: string | null | undefined;
    let logoPath: string | null | undefined;
    let removeLogo = false;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      name = String(formData.get('name') || '');
      address = formData.get('address') != null ? String(formData.get('address')) : undefined;
      phone = formData.get('phone') != null ? String(formData.get('phone')) : undefined;
      removeLogo = formData.get('removeLogo') === 'true';

      const logoFile = formData.get('logo');
      if (logoFile instanceof File && logoFile.size > 0) {
        const brandingViolation = await requireFeature(companyId, 'company_branding');
        if (brandingViolation) return subscriptionError(brandingViolation);

        if (!ALLOWED_TYPES[logoFile.type]) {
          return NextResponse.json(
            { error: 'Format logo harus JPG, PNG, WEBP, atau GIF' },
            { status: 400 }
          );
        }
        if (logoFile.size > MAX_SIZE) {
          return NextResponse.json({ error: 'Ukuran logo maksimal 2MB' }, { status: 400 });
        }

        const ext = ALLOWED_TYPES[logoFile.type];
        const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'logos');
        await mkdir(uploadDir, { recursive: true });

        const existing = await prisma.company.findUnique({
          where: { id: companyId },
          select: { logo: true },
        });

        if (existing?.logo?.startsWith('/uploads/logos/')) {
          const oldPath = path.join(process.cwd(), 'public', existing.logo);
          await unlink(oldPath).catch(() => undefined);
        }

        const filename = `${companyId}-${Date.now()}.${ext}`;
        const buffer = Buffer.from(await logoFile.arrayBuffer());
        await writeFile(path.join(uploadDir, filename), buffer);
        logoPath = `/uploads/logos/${filename}`;
      } else if (removeLogo) {
        const existing = await prisma.company.findUnique({
          where: { id: companyId },
          select: { logo: true },
        });
        if (existing?.logo?.startsWith('/uploads/logos/')) {
          const oldPath = path.join(process.cwd(), 'public', existing.logo);
          await unlink(oldPath).catch(() => undefined);
        }
        logoPath = null;
      }
    } else {
      const body = await req.json();
      name = body.name;
      address = body.address;
      phone = body.phone;
    }

    if (!name?.trim()) {
      return NextResponse.json({ error: 'Nama wajib diisi' }, { status: 400 });
    }

    const company = await prisma.company.update({
      where: { id: companyId },
      data: {
        name: name.trim(),
        address: address ?? null,
        phone: phone ?? null,
        ...(logoPath !== undefined ? { logo: logoPath } : {}),
      },
    });

    return NextResponse.json(company);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
