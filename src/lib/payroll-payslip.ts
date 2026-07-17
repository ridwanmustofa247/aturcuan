import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatPeriod } from '@/lib/utils';
import { payRateTypeLabel, type PayRateType } from '@/lib/payroll-ui';

export type PayslipLine = {
  kind: 'ALLOWANCE' | 'DEDUCTION' | string;
  name: string;
  amount: number;
};

export type PayslipData = {
  companyName?: string | null;
  employeeName: string;
  roleTitle?: string | null;
  period: string;
  payDate?: string | Date | null;
  payRateType: PayRateType | string;
  rateAmount: number;
  attendanceDays: number;
  absentDays: number;
  hoursWorked: number;
  earnedAmount: number;
  lines: PayslipLine[];
  grossAmount: number;
  deductionTotal: number;
  netAmount: number;
  status?: string;
};

function formatIdr(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatPayDate(value?: string | Date | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function unitSummary(data: PayslipData) {
  if (data.payRateType === 'HOURLY') {
    return `${data.hoursWorked} jam × ${formatIdr(data.rateAmount)}`;
  }
  if (data.payRateType === 'DAILY') {
    return `${data.attendanceDays} hari × ${formatIdr(data.rateAmount)}`;
  }
  return `Gaji bulanan ${formatIdr(data.rateAmount)}`;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function exportPayslipPdf(data: PayslipData) {
  const doc = new jsPDF();
  const brand = data.companyName?.trim() || 'AturCuan';
  const periodLabel = formatPeriod(data.period);
  const safeName = data.employeeName.replace(/[^\w\-]+/g, '_').slice(0, 40);

  doc.setFontSize(16);
  doc.text(brand, 14, 18);
  doc.setFontSize(13);
  doc.text('Slip Gaji', 14, 28);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Periode: ${periodLabel}`, 14, 36);
  doc.text(`Tanggal bayar: ${formatPayDate(data.payDate)}`, 14, 42);
  if (data.status) {
    doc.text(`Status: ${data.status}`, 14, 48);
  }
  doc.setTextColor(0);

  doc.setFontSize(11);
  doc.text(data.employeeName, 14, 60);
  doc.setFontSize(10);
  doc.setTextColor(80);
  if (data.roleTitle) {
    doc.text(data.roleTitle, 14, 66);
  }
  doc.text(
    `Rate: ${payRateTypeLabel(data.payRateType)} · ${formatIdr(data.rateAmount)}`,
    14,
    data.roleTitle ? 72 : 66
  );
  doc.setTextColor(0);

  const startY = data.roleTitle ? 80 : 74;
  const body: string[][] = [
    ['Upah pokok (earned)', unitSummary(data), formatIdr(data.earnedAmount)],
  ];

  for (const line of data.lines.filter((l) => l.kind === 'ALLOWANCE')) {
    body.push(['Tunjangan', line.name, formatIdr(line.amount)]);
  }
  body.push(['', 'Penghasilan kotor', formatIdr(data.grossAmount)]);

  for (const line of data.lines.filter((l) => l.kind === 'DEDUCTION')) {
    body.push(['Potongan', line.name, `−${formatIdr(line.amount)}`]);
  }
  body.push(['', 'Total potongan', `−${formatIdr(data.deductionTotal)}`]);
  body.push(['', 'Take-home / Netto', formatIdr(data.netAmount)]);

  autoTable(doc, {
    startY,
    head: [['Jenis', 'Keterangan', 'Jumlah']],
    body,
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    columnStyles: {
      0: { cellWidth: 40 },
      1: { cellWidth: 85 },
      2: { cellWidth: 50, halign: 'right' },
    },
  });

  const finalY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY + 40;

  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text(
    `Kehadiran: ${data.attendanceDays} hari · Absen: ${data.absentDays} hari` +
      (data.payRateType === 'HOURLY' ? ` · Jam: ${data.hoursWorked}` : ''),
    14,
    finalY + 12
  );
  doc.text('Dicetak dari AturCuan', 14, finalY + 20);

  const blob = doc.output('blob');
  triggerDownload(blob, `slip-gaji-${safeName}-${data.period}.pdf`);
}
