import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import {
  calendarDaysInPeriod,
  isAttendanceStatus,
  periodDateRange,
  toUtcDateOnly,
  workingDaysInPeriod,
} from '@/lib/payroll';

export async function GET(req: Request) {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const { searchParams } = new URL(req.url);
    const period = searchParams.get('period') || '';
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return NextResponse.json({ error: 'Parameter period (YYYY-MM) wajib' }, { status: 400 });
    }

    const { start, end } = periodDateRange(period);
    const [employees, records] = await Promise.all([
      prisma.employee.findMany({
        where: { companyId, status: 'ACTIVE' },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          roleTitle: true,
          payRateType: true,
          rateAmount: true,
          defaultHoursPerDay: true,
          status: true,
        },
      }),
      prisma.attendanceRecord.findMany({
        where: {
          companyId,
          date: { gte: start, lt: end },
        },
        orderBy: { date: 'asc' },
      }),
    ]);

    return NextResponse.json({
      period,
      calendarDays: calendarDaysInPeriod(period).map((d) => d.toISOString().slice(0, 10)),
      workingDays: workingDaysInPeriod(period).map((d) => d.toISOString().slice(0, 10)),
      employees,
      records: records.map((r) => ({
        ...r,
        date: r.date.toISOString().slice(0, 10),
      })),
    });
  } catch (error) {
    console.error('GET /api/attendance', error);
    return NextResponse.json({ error: 'Gagal memuat absensi' }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const body = await req.json();
    const rawItems = Array.isArray(body.items)
      ? body.items
      : body.employeeId && body.date && 'status' in body
        ? [body]
        : null;

    if (!rawItems || rawItems.length === 0) {
      return NextResponse.json({ error: 'Data absensi tidak lengkap' }, { status: 400 });
    }

    const employeeIds = [...new Set(rawItems.map((i: { employeeId?: string }) => i.employeeId))];
    const employees = await prisma.employee.findMany({
      where: { companyId, id: { in: employeeIds.filter(Boolean) as string[] } },
      select: { id: true },
    });
    const validIds = new Set(employees.map((e) => e.id));

    const upserts: {
      employeeId: string;
      date: Date;
      status: string;
      hoursWorked: number | null;
      note: string | null;
    }[] = [];
    const clears: { employeeId: string; date: Date }[] = [];

    for (const item of rawItems) {
      const employeeId = typeof item.employeeId === 'string' ? item.employeeId : '';
      if (!validIds.has(employeeId)) {
        return NextResponse.json({ error: 'Karyawan tidak valid' }, { status: 400 });
      }
      if (!item.date) {
        return NextResponse.json({ error: 'Tanggal absensi wajib' }, { status: 400 });
      }
      const date = toUtcDateOnly(item.date);
      const clearStatus =
        item.status == null || item.status === '' || item.status === 'CLEAR';
      if (clearStatus) {
        clears.push({ employeeId, date });
        continue;
      }
      if (!isAttendanceStatus(item.status)) {
        return NextResponse.json({ error: 'Status absensi tidak valid' }, { status: 400 });
      }
      let hoursWorked: number | null = null;
      if (item.hoursWorked != null && item.hoursWorked !== '') {
        const h = Number(item.hoursWorked);
        if (!Number.isFinite(h) || h < 0 || h > 24) {
          return NextResponse.json({ error: 'Jam kerja harus 0–24' }, { status: 400 });
        }
        hoursWorked = h;
      }
      const note = typeof item.note === 'string' ? item.note.trim() || null : null;
      upserts.push({ employeeId, date, status: item.status, hoursWorked, note });
    }

    const results = await prisma.$transaction(async (tx) => {
      if (clears.length > 0) {
        await tx.attendanceRecord.deleteMany({
          where: {
            companyId,
            OR: clears.map((c) => ({ employeeId: c.employeeId, date: c.date })),
          },
        });
      }
      return Promise.all(
        upserts.map((row) =>
          tx.attendanceRecord.upsert({
            where: {
              employeeId_date: {
                employeeId: row.employeeId,
                date: row.date,
              },
            },
            create: {
              companyId,
              employeeId: row.employeeId,
              date: row.date,
              status: row.status,
              hoursWorked: row.hoursWorked,
              note: row.note,
            },
            update: {
              status: row.status,
              hoursWorked: row.hoursWorked,
              note: row.note,
            },
          })
        )
      );
    });

    return NextResponse.json({
      records: results.map((r) => ({
        ...r,
        date: r.date.toISOString().slice(0, 10),
      })),
      cleared: clears.length,
    });
  } catch (error) {
    console.error('PUT /api/attendance', error);
    return NextResponse.json({ error: 'Gagal menyimpan absensi' }, { status: 500 });
  }
}
