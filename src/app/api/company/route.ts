import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { mkdir, writeFile, unlink } from 'fs/promises';
import path from 'path';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { requireCompanyAccess } from '@/lib/api-auth';
import { validateImageUpload } from '@/lib/image-upload';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        name: true,
        accountType: true,
        address: true,
        phone: true,
        logo: true,
        fiscalYearStart: true,
        tutorialStep: true,
        createdAt: true,
      },
    });

    return NextResponse.json(company);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER', 'ADMIN'] });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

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

        const validated = await validateImageUpload(logoFile);
        if (!validated.ok) {
          return NextResponse.json({ error: validated.error }, { status: 400 });
        }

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

        const filename = `${companyId}-${Date.now()}.${validated.image.ext}`;
        await writeFile(path.join(uploadDir, filename), validated.image.buffer);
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
      select: {
        id: true,
        name: true,
        accountType: true,
        address: true,
        phone: true,
        logo: true,
        fiscalYearStart: true,
        tutorialStep: true,
        createdAt: true,
      },
    });

    return NextResponse.json(company);
  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
