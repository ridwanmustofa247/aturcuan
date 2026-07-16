import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatPeriod } from '@/lib/utils';

export type ReportExportData = {
  incomeByCategory: { name: string; amount: number }[];
  expenseByCategory: { name: string; amount: number }[];
  totalIncome: number;
  totalExpense: number;
  profit: number;
  monthlyTrend?: { month: string; income: number; expense: number }[];
};

export type ReportExportType = 'income-statement' | 'cash-flow';

type ExportOptions = {
  data: ReportExportData;
  period: string;
  type: ReportExportType;
  companyName?: string | null;
};

function reportTitle(type: ReportExportType) {
  return type === 'income-statement' ? 'Laporan Laba Rugi' : 'Laporan Arus Kas';
}

function fileSlug(type: ReportExportType, period: string) {
  const kind = type === 'income-statement' ? 'laba-rugi' : 'arus-kas';
  return `${kind}-${period}`;
}

function formatIdr(amount: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function buildRows(data: ReportExportData, type: ReportExportType) {
  const incomeLabel = type === 'income-statement' ? 'PENDAPATAN' : 'Kas Masuk';
  const expenseLabel = type === 'income-statement' ? 'PENGELUARAN BEBAN' : 'Kas Keluar';
  const netLabel =
    type === 'income-statement' ? 'LABA / RUGI BERSIH' : 'KENAIKAN (PENURUNAN) KAS BERSIH';

  const rows: (string | number)[][] = [];

  rows.push([incomeLabel, '']);
  if (data.incomeByCategory.length === 0) {
    rows.push(['  Tidak ada pendapatan', 0]);
  } else {
    for (const item of data.incomeByCategory) {
      rows.push([`  ${item.name}`, item.amount]);
    }
  }
  rows.push(['Total Pendapatan / Kas Masuk', data.totalIncome]);
  rows.push(['', '']);

  rows.push([expenseLabel, '']);
  if (data.expenseByCategory.length === 0) {
    rows.push(['  Tidak ada pengeluaran', 0]);
  } else {
    for (const item of data.expenseByCategory) {
      rows.push([`  ${item.name}`, item.amount]);
    }
  }
  rows.push(['Total Pengeluaran / Kas Keluar', data.totalExpense]);
  rows.push(['', '']);
  rows.push([netLabel, data.profit]);

  return rows;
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

export function exportReportPdf({ data, period, type, companyName }: ExportOptions) {
  const doc = new jsPDF();
  const title = reportTitle(type);
  const periodLabel = formatPeriod(period);
  const brand = companyName?.trim() || 'AturCuan';

  doc.setFontSize(16);
  doc.text(brand, 14, 18);
  doc.setFontSize(13);
  doc.text(title, 14, 28);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`Periode: ${periodLabel}`, 14, 36);
  doc.setTextColor(0);

  const body = buildRows(data, type).map(([desc, amount]) => [
    String(desc),
    typeof amount === 'number' ? formatIdr(amount) : String(amount),
  ]);

  autoTable(doc, {
    startY: 42,
    head: [['Deskripsi', 'Jumlah']],
    body,
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    columnStyles: {
      0: { cellWidth: 120 },
      1: { cellWidth: 55, halign: 'right' },
    },
    didParseCell: (hookData) => {
      const text = String(hookData.cell.raw ?? '');
      if (
        text.startsWith('PENDAPATAN') ||
        text.startsWith('PENGELUARAN') ||
        text.startsWith('Kas Masuk') ||
        text.startsWith('Kas Keluar') ||
        text.startsWith('Total') ||
        text.startsWith('LABA') ||
        text.startsWith('KENAIKAN')
      ) {
        hookData.cell.styles.fontStyle = 'bold';
      }
    },
  });

  if (type === 'cash-flow' && data.monthlyTrend && data.monthlyTrend.length > 0) {
    const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 42;
    doc.setFontSize(12);
    doc.text('Tren Arus Kas (6 Bulan)', 14, finalY + 14);

    autoTable(doc, {
      startY: finalY + 18,
      head: [['Bulan', 'Kas Masuk', 'Kas Keluar', 'Net']],
      body: data.monthlyTrend.map((row) => [
        row.month,
        formatIdr(row.income),
        formatIdr(row.expense),
        formatIdr(row.income - row.expense),
      ]),
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      columnStyles: {
        1: { halign: 'right' },
        2: {halign: 'right' },
        3: {halign: 'right' },
      },
    });
  }

  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text(`Diekspor dari AturCuan — ${new Date().toLocaleString('id-ID')}`, 14, 290);

  doc.save(`${fileSlug(type, period)}.pdf`);
}

export function exportReportExcel({ data, period, type, companyName }: ExportOptions) {
  const title = reportTitle(type);
  const periodLabel = formatPeriod(period);
  const brand = companyName?.trim() || 'AturCuan';
  const rows = buildRows(data, type);

  const sheetData: (string | number)[][] = [
    [brand],
    [title],
    [`Periode: ${periodLabel}`],
    [],
    ['Deskripsi', 'Jumlah'],
    ...rows,
  ];

  if (type === 'cash-flow' && data.monthlyTrend && data.monthlyTrend.length > 0) {
    sheetData.push([]);
    sheetData.push(['Tren Arus Kas (6 Bulan)']);
    sheetData.push(['Bulan', 'Kas Masuk', 'Kas Keluar', 'Net']);
    for (const row of data.monthlyTrend) {
      sheetData.push([row.month, row.income, row.expense, row.income - row.expense]);
    }
  }

  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
  worksheet['!cols'] = [{ wch: 40 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(workbook, worksheet, type === 'income-statement' ? 'Laba Rugi' : 'Arus Kas');

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, `${fileSlug(type, period)}.xlsx`);
}
