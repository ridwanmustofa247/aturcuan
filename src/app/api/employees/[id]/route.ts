import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import { isPayRateType } from '@/lib/payroll';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;
    const existing = await prisma.employee.findFirst({ where: { id, companyId } });
    if (!existing) {
      return NextResponse.json({ error: 'Karyawan tidak ditemukan' }, { status: 404 });
    }

    const body = await req.json();
    const name = typeof body.name === 'string' ? body.name.trim() : existing.name;
    const phone = typeof body.phone === 'string' ? body.phone.trim() : existing.phone ?? '';
    const roleTitle =
      typeof body.roleTitle === 'string' ? body.roleTitle.trim() : existing.roleTitle ?? '';
    const bankAccount =
      typeof body.bankAccount === 'string' ? body.bankAccount.trim() : existing.bankAccount ?? '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : existing.notes ?? '';
    const payRateType = body.payRateType ?? existing.payRateType;
    const rateAmount =
      body.rateAmount !== undefined ? Number(body.rateAmount) : existing.rateAmount;
    const defaultHoursPerDay =
      body.defaultHoursPerDay !== undefined
        ? Number(body.defaultHoursPerDay)
        : existing.defaultHoursPerDay;
    const dailyTransportAllowance =
      body.dailyTransportAllowance !== undefined
        ? Number(body.dailyTransportAllowance)
        : existing.dailyTransportAllowance;
    const dailyMealAllowance =
      body.dailyMealAllowance !== undefined
        ? Number(body.dailyMealAllowance)
        : existing.dailyMealAllowance;
    const status =
      body.status === 'INACTIVE' || body.status === 'ACTIVE' ? body.status : existing.status;
    const joinDate =
      body.joinDate === null
        ? null
        : body.joinDate
          ? new Date(body.joinDate)
          : existing.joinDate;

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

    const employee = await prisma.employee.update({
      where: { id },
      data: {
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

    return NextResponse.json(employee);
  } catch (error) {
    console.error('PUT /api/employees/[id]', error);
    return NextResponse.json({ error: 'Gagal memperbarui karyawan' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const { id } = await params;
    const existing = await prisma.employee.findFirst({
      where: { id, companyId },
      include: { _count: { select: { payrollItems: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Karyawan tidak ditemukan' }, { status: 404 });
    }

    if (existing._count.payrollItems > 0) {
      const employee = await prisma.employee.update({
        where: { id },
        data: { status: 'INACTIVE' },
      });
      return NextResponse.json({
        employee,
        softDeleted: true,
        message: 'Karyawan punya riwayat gaji — status diubah menjadi nonaktif',
      });
    }

    await prisma.employee.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/employees/[id]', error);
    return NextResponse.json({ error: 'Gagal menghapus karyawan' }, { status: 500 });
  }
}
