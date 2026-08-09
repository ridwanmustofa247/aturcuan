import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { validateImageUpload } from '@/lib/image-upload';
import { removeUploadByUrl, saveUpload } from '@/lib/uploads';

type PayslipSettingsRow = {
  name: string;
  address: string | null;
  phone: string | null;
  logo: string | null;
  payslipSignature: string | null;
  payslipSignerName: string | null;
  payslipPrimaryColor: string | null;
  payslipAccentColor: string | null;
};

async function getPayslipSettings(companyId: string): Promise<PayslipSettingsRow | null> {
  return prisma.company.findUnique({
    where: { id: companyId },
    select: {
      name: true,
      address: true,
      phone: true,
      logo: true,
      payslipSignature: true,
      payslipSignerName: true,
      payslipPrimaryColor: true,
      payslipAccentColor: true,
    },
  });
}

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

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

    const formData = await req.formData();
    const removeLogo = formData.get('removeLogo') === 'true';
    const removeSignature = formData.get('removeSignature') === 'true';
    const signerRaw = formData.get('payslipSignerName');
    const nameRaw = formData.get('name');
    const phoneRaw = formData.get('phone');
    const addressRaw = formData.get('address');
    const companyName = nameRaw != null ? String(nameRaw).trim() : undefined;
    const companyPhone = phoneRaw != null ? String(phoneRaw).trim() : undefined;
    const companyAddress = addressRaw != null ? String(addressRaw).trim() : undefined;
    if (companyName !== undefined && (companyName.length < 2 || companyName.length > 160)) {
      return NextResponse.json({ error: 'Nama perusahaan harus 2-160 karakter' }, { status: 400 });
    }
    if (companyPhone !== undefined && companyPhone.length > 40) {
      return NextResponse.json({ error: 'Nomor telepon maksimal 40 karakter' }, { status: 400 });
    }
    if (companyAddress !== undefined && companyAddress.length > 500) {
      return NextResponse.json({ error: 'Alamat maksimal 500 karakter' }, { status: 400 });
    }
    const primaryColorRaw = formData.get('payslipPrimaryColor');
    const accentColorRaw = formData.get('payslipAccentColor');
    const hexColor = /^#[0-9a-fA-F]{6}$/;
    const payslipPrimaryColor = primaryColorRaw != null ? String(primaryColorRaw).trim() : undefined;
    const payslipAccentColor = accentColorRaw != null ? String(accentColorRaw).trim() : undefined;
    if ((payslipPrimaryColor && !hexColor.test(payslipPrimaryColor)) || (payslipAccentColor && !hexColor.test(payslipAccentColor))) {
      return NextResponse.json({ error: 'Warna slip gaji harus berupa kode HEX 6 digit' }, { status: 400 });
    }
    const payslipSignerName =
      signerRaw != null ? String(signerRaw).trim() || null : undefined;
    if (payslipSignerName && payslipSignerName.length > 120) {
      return NextResponse.json(
        { error: 'Nama penanda tangan maksimal 120 karakter' },
        { status: 400 },
      );
    }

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

      await removeUploadByUrl(existing?.logo);

      const filename = `${companyId}-${Date.now()}.${validated.image.ext}`;
      logoPath = await saveUpload('logos', filename, validated.image.buffer);
    } else if (removeLogo) {
      await removeUploadByUrl(existing?.logo);
      logoPath = null;
    }

    const signatureFile = formData.get('signature');
    if (signatureFile instanceof File && signatureFile.size > 0) {
      const validated = await validateImageUpload(signatureFile);
      if (!validated.ok) {
        return NextResponse.json({ error: validated.error }, { status: 400 });
      }

      await removeUploadByUrl(existing?.payslipSignature);

      const filename = `${companyId}-${Date.now()}.${validated.image.ext}`;
      signaturePath = await saveUpload('signatures', filename, validated.image.buffer);
    } else if (removeSignature) {
      await removeUploadByUrl(existing?.payslipSignature);
      signaturePath = null;
    }

    await prisma.company.update({
      where: { id: companyId },
      data: {
        ...(logoPath !== undefined ? { logo: logoPath } : {}),
        ...(signaturePath !== undefined ? { payslipSignature: signaturePath } : {}),
        ...(companyName !== undefined ? { name: companyName } : {}),
        ...(companyPhone !== undefined ? { phone: companyPhone || null } : {}),
        ...(companyAddress !== undefined ? { address: companyAddress || null } : {}),
        ...(payslipSignerName !== undefined ? { payslipSignerName } : {}),
        ...(payslipPrimaryColor !== undefined ? { payslipPrimaryColor } : {}),
        ...(payslipAccentColor !== undefined ? { payslipAccentColor } : {}),
      },
    });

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
