import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireCompanyAccess } from '@/lib/api-auth';
import { requireFeature, subscriptionError } from '@/lib/subscription/enforce';
import {
  calculatePayrollAmounts,
  isPayRateType,
  periodDateRange,
  type AttendanceStatus,
  type PayRateType,
} from '@/lib/payroll';
import { payrollRunInclude, serializePayrollRun } from '@/lib/payroll-server';
import {
  getCachedCompanyView,
  invalidateCompanyDependencies,
} from '@/lib/cache/company-view-cache';

export async function GET() {
  try {
    const authResult = await requireCompanyAccess();
    if (!authResult.ok) return authResult.response;
    const { companyId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const payload = await getCachedCompanyView(
      {
        companyId,
        resource: 'payroll',
        dependencies: ['payroll-data'],
      },
      async () => {
        const runs = await prisma.payrollRun.findMany({
          where: { companyId },
          include: {
            account: { select: { id: true, name: true } },
            _count: { select: { items: true } },
            items: { select: { netAmount: true, grossAmount: true } },
          },
          orderBy: { period: 'desc' },
        });
        return {
          runs: runs.map((run) => ({
            id: run.id,
            period: run.period,
            payDate: run.payDate,
            status: run.status,
            account: run.account,
            itemCount: run._count.items,
            totalNet: run.items.reduce((sum, item) => sum + item.netAmount, 0),
            totalGross: run.items.reduce((sum, item) => sum + item.grossAmount, 0),
            createdAt: run.createdAt,
          })),
        };
      }
    );

    return NextResponse.json(payload);
  } catch (error) {
    console.error('GET /api/payroll', error);
    return NextResponse.json({ error: 'Gagal memuat gajian' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const authResult = await requireCompanyAccess({ write: true });
    if (!authResult.ok) return authResult.response;
    const { companyId, userId } = authResult.auth;

    const featureViolation = await requireFeature(companyId, 'payroll');
    if (featureViolation) return subscriptionError(featureViolation);

    const body = await req.json();
    const period = typeof body.period === 'string' ? body.period : '';
    if (!/^\d{4}-\d{2}$/.test(period)) {
      return NextResponse.json({ error: 'Periode (YYYY-MM) wajib' }, { status: 400 });
    }

    const existing = await prisma.payrollRun.findUnique({
      where: { companyId_period: { companyId, period } },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Gajian periode ${period} sudah ada`, runId: existing.id },
        { status: 409 }
      );
    }

    const payDate = body.payDate ? new Date(body.payDate) : new Date();
    if (Number.isNaN(payDate.getTime())) {
      return NextResponse.json({ error: 'Tanggal bayar tidak valid' }, { status: 400 });
    }

    const { start, end } = periodDateRange(period);
    const [employees, attendance] = await Promise.all([
      prisma.employee.findMany({
        where: { companyId, status: 'ACTIVE' },
        orderBy: { name: 'asc' },
      }),
      prisma.attendanceRecord.findMany({
        where: { companyId, date: { gte: start, lt: end } },
      }),
    ]);

    if (employees.length === 0) {
      return NextResponse.json(
        { error: 'Belum ada karyawan aktif. Tambah karyawan dulu.' },
        { status: 400 }
      );
    }

    const attendanceByEmployee = new Map<string, typeof attendance>();
    for (const row of attendance) {
      const list = attendanceByEmployee.get(row.employeeId) || [];
      list.push(row);
      attendanceByEmployee.set(row.employeeId, list);
    }

    const run = await prisma.$transaction(async (db) => {
      const created = await db.payrollRun.create({
        data: {
          companyId,
          period,
          payDate,
          status: 'DRAFT',
          createdById: userId,
        },
      });

      for (const emp of employees) {
        const payRateType = isPayRateType(emp.payRateType)
          ? emp.payRateType
          : ('MONTHLY' as PayRateType);
        const rows = attendanceByEmployee.get(emp.id) || [];
        const calc = calculatePayrollAmounts({
          payRateType,
          rateAmount: emp.rateAmount,
          defaultHoursPerDay: emp.defaultHoursPerDay,
          period,
          attendance: rows.map((r) => ({
            date: r.date,
            status: r.status as AttendanceStatus,
            hoursWorked: r.hoursWorked,
          })),
          dailyTransportAllowance: emp.dailyTransportAllowance,
          dailyMealAllowance: emp.dailyMealAllowance,
        });

        await db.payrollItem.create({
          data: {
            payrollRunId: created.id,
            employeeId: emp.id,
            companyId,
            payRateType,
            rateAmount: emp.rateAmount,
            attendanceDays: calc.attendanceDays,
            absentDays: calc.absentDays,
            hoursWorked: calc.hoursWorked,
            earnedAmount: calc.earnedAmount,
            grossAmount: calc.grossAmount,
            deductionTotal: calc.deductionTotal,
            netAmount: calc.netAmount,
            lines: {
              create: calc.lines.map((l) => ({
                kind: l.kind,
                name: l.name,
                amount: l.amount,
              })),
            },
          },
        });
      }

      return db.payrollRun.findUniqueOrThrow({
        where: { id: created.id },
        include: payrollRunInclude,
      });
    });

    await invalidateCompanyDependencies(companyId, ['payroll-data']);
    return NextResponse.json(serializePayrollRun(run), { status: 201 });
  } catch (error) {
    console.error('POST /api/payroll', error);
    return NextResponse.json({ error: 'Gagal membuat gajian' }, { status: 500 });
  }
}
