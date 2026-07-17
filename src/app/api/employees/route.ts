import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { isPayRateType, payRateTypeLabel } from '@/lib/payroll';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const employees = await prisma.employee.findMany({
      where: { companyId },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });

    return NextResponse.json({
      employees: employees.map((e) => ({
        ...e,
        payRateTypeLabel: payRateTypeLabel(e.payRateType),
      })),
    });
  } catch (error) {
    console.error('GET /api/employees', error);
    return NextResponse.json({ error: 'Gagal memuat karyawan' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const roleTitle = typeof body.roleTitle === 'string' ? body.roleTitle.trim() : '';
    const bankAccount = typeof body.bankAccount === 'string' ? body.bankAccount.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
    const payRateType = body.payRateType;
    const rateAmount = Number(body.rateAmount);
    const defaultHoursPerDay = Number(body.defaultHoursPerDay ?? 8);
    const dailyTransportAllowance = Number(body.dailyTransportAllowance ?? 0);
    const dailyMealAllowance = Number(body.dailyMealAllowance ?? 0);
    const status = body.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const joinDate = body.joinDate ? new Date(body.joinDate) : null;

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Nama karyawan minimal 2 karakter' }, { status: 400 });
    }
    if (!isPayRateType(payRateType)) {
      return NextResponse.json({ error: 'Tipe rate gaji tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(rateAmount) || rateAmount < 0) {
      return NextResponse.json({ error: 'Nominal rate tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(defaultHoursPerDay) || defaultHoursPerDay <= 0 || defaultHoursPerDay > 24) {
      return NextResponse.json({ error: 'Jam default per hari harus 1–24' }, { status: 400 });
    }
    if (!Number.isFinite(dailyTransportAllowance) || dailyTransportAllowance < 0) {
      return NextResponse.json({ error: 'Tunjangan transport tidak valid' }, { status: 400 });
    }
    if (!Number.isFinite(dailyMealAllowance) || dailyMealAllowance < 0) {
      return NextResponse.json({ error: 'Tunjangan makan tidak valid' }, { status: 400 });
    }

    const employee = await prisma.employee.create({
      data: {
        companyId,
        name,
        phone: phone || null,
        roleTitle: roleTitle || null,
        payRateType,
        rateAmount,
        defaultHoursPerDay,
        dailyTransportAllowance: payRateType === 'MONTHLY' ? dailyTransportAllowance : 0,
        dailyMealAllowance: payRateType === 'MONTHLY' ? dailyMealAllowance : 0,
        bankAccount: bankAccount || null,
        status,
        joinDate: joinDate && !Number.isNaN(joinDate.getTime()) ? joinDate : null,
        notes: notes || null,
      },
    });

    return NextResponse.json(employee, { status: 201 });
  } catch (error) {
    console.error('POST /api/employees', error);
    return NextResponse.json({ error: 'Gagal menambah karyawan' }, { status: 500 });
  }
}
