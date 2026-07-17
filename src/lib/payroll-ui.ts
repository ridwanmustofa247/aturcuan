/** UI-only payroll helpers — safe for Client Components. */

export type PayRateType = 'MONTHLY' | 'DAILY' | 'HOURLY';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | 'SICK';

export function payRateTypeLabel(type: PayRateType | string) {
  if (type === 'DAILY') return 'Harian';
  if (type === 'HOURLY') return 'Per jam';
  return 'Bulanan';
}

export function attendanceStatusLabel(status: AttendanceStatus | string) {
  switch (status) {
    case 'PRESENT':
      return 'Hadir';
    case 'ABSENT':
      return 'Absen';
    case 'LATE':
      return 'Telat';
    case 'LEAVE':
      return 'Izin';
    case 'SICK':
      return 'Sakit';
    default:
      return status;
  }
}
