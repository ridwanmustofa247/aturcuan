import { NextResponse } from 'next/server';
import { mkdir, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { validateImageUpload } from '@/lib/image-upload';

async function removeUploadIfLocal(filePath: string | null | undefined, prefix: string) {
  if (!filePath?.startsWith(prefix)) return;
  const oldPath = path.join(process.cwd(), 'public', filePath);
  await unlink(oldPath).catch(() => undefined);
}

/** Ensure payslip columns exist on whatever DB this process is connected to. */
async function ensurePayslipColumns() {
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "payslipSignature" TEXT`
  );
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "payslipSignerName" TEXT`
  );
}

type PayslipSettingsRow = {
  name: string;
  address: string | null;
  phone: string | null;
  logo: string | null;
  payslipSignature: string | null;
  payslipSignerName: string | null;
};

async function getPayslipSettings(companyId: string): Promise<PayslipSettingsRow | null> {
  const rows = await prisma.$queryRaw<PayslipSettingsRow[]>`
    SELECT name, address, phone, logo, "payslipSignature", "payslipSignerName"
    FROM "Company"
    WHERE id = ${companyId}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    await ensurePayslipColumns();
    const company = await getPayslipSettings(companyId);

    if (!company) {
      return NextResponse.json({ error: 'Perusahaan tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json(company);
  } catch (error) {
    console.error('GET /api/payroll/settings', error);
    return NextResponse.json({ error: 'Gagal memuat pengaturan slip gaji' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true, roles: ['OWNER', 'ADMIN'] });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    await ensurePayslipColumns();

    const formData = await req.formData();
    const removeLogo = formData.get('removeLogo') === 'true';
    const removeSignature = formData.get('removeSignature') === 'true';
    const signerRaw = formData.get('payslipSignerName');
    const payslipSignerName =
      signerRaw != null ? String(signerRaw).trim() || null : undefined;

    let logoPath: string | null | undefined;
    let signaturePath: string | null | undefined;

    const existing = await getPayslipSettings(companyId);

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
      await removeUploadIfLocal(existing?.logo, '/uploads/logos/');

      const filename = `${companyId}-${Date.now()}.${validated.image.ext}`;
      await writeFile(path.join(uploadDir, filename), validated.image.buffer);
      logoPath = `/uploads/logos/${filename}`;
    } else if (removeLogo) {
      await removeUploadIfLocal(existing?.logo, '/uploads/logos/');
      logoPath = null;
    }

    const signatureFile = formData.get('signature');
    if (signatureFile instanceof File && signatureFile.size > 0) {
      const validated = await validateImageUpload(signatureFile);
      if (!validated.ok) {
        return NextResponse.json({ error: validated.error }, { status: 400 });
      }

      const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'signatures');
      await mkdir(uploadDir, { recursive: true });
      await removeUploadIfLocal(existing?.payslipSignature, '/uploads/signatures/');

      const filename = `${companyId}-${Date.now()}.${validated.image.ext}`;
      await writeFile(path.join(uploadDir, filename), validated.image.buffer);
      signaturePath = `/uploads/signatures/${filename}`;
    } else if (removeSignature) {
      await removeUploadIfLocal(existing?.payslipSignature, '/uploads/signatures/');
      signaturePath = null;
    }

    if (logoPath !== undefined) {
      await prisma.$executeRaw`
        UPDATE "Company" SET logo = ${logoPath} WHERE id = ${companyId}
      `;
    }
    if (signaturePath !== undefined) {
      await prisma.$executeRaw`
        UPDATE "Company" SET "payslipSignature" = ${signaturePath} WHERE id = ${companyId}
      `;
    }
    if (payslipSignerName !== undefined) {
      await prisma.$executeRaw`
        UPDATE "Company" SET "payslipSignerName" = ${payslipSignerName} WHERE id = ${companyId}
      `;
    }

    const company = await getPayslipSettings(companyId);
    if (!company) {
      return NextResponse.json({ error: 'Perusahaan tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json(company);
  } catch (error) {
    console.error('PUT /api/payroll/settings', error);
    return NextResponse.json({ error: 'Gagal menyimpan pengaturan slip gaji' }, { status: 500 });
  }
}
