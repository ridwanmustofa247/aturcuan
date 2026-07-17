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
  companyAddress?: string | null;
  companyPhone?: string | null;
  companyLogoUrl?: string | null;
  signatureUrl?: string | null;
  signerName?: string | null;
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

type LoadedImage = {
  dataUrl: string;
  format: 'JPEG' | 'PNG' | 'WEBP';
  width: number;
  height: number;
};

/** jsPDF Helvetica lacks many Unicode glyphs — keep ASCII-safe. */
function formatIdr(amount: number) {
  const n = new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.abs(amount));
  return amount < 0 ? `-Rp ${n}` : `Rp ${n}`;
}

function formatPayDate(value?: string | Date | null) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function statusLabel(status?: string) {
  if (status === 'PAID') return 'Dibayar';
  if (status === 'CANCELED') return 'Dibatalkan';
  if (status === 'DRAFT') return 'Draft';
  return status || '-';
}

function unitSummary(data: PayslipData) {
  if (data.payRateType === 'HOURLY') {
    return `${data.hoursWorked} jam x ${formatIdr(data.rateAmount)}`;
  }
  if (data.payRateType === 'DAILY') {
    return `${data.attendanceDays} hari hadir x ${formatIdr(data.rateAmount)}`;
  }
  return `Gaji bulanan ${formatIdr(data.rateAmount)}`;
}

function attendanceKeterangan(data: PayslipData) {
  if (data.payRateType === 'HOURLY') {
    return `${data.attendanceDays} hari hadir, ${data.hoursWorked} jam, absen ${data.absentDays} hari`;
  }
  return `${data.attendanceDays} hari hadir, absen ${data.absentDays} hari`;
}

/** Enrich plain line names (older runs) with hari x rate when possible. */
function lineKeterangan(line: PayslipLine, data: PayslipData): string {
  const name = line.name.replace(/×/g, 'x').replace(/·/g, ',').trim();
  if (/\d+\s*hari/.test(name)) return name;

  if (
    line.kind === 'ALLOWANCE' &&
    data.attendanceDays > 0 &&
    /^Tunjangan (transport|makan)$/i.test(name)
  ) {
    const perDay = line.amount / data.attendanceDays;
    return `${name} (${data.attendanceDays} hari x ${formatIdr(perDay)})`;
  }

  if (
    line.kind === 'DEDUCTION' &&
    data.absentDays > 0 &&
    /^Potongan absen$/i.test(name)
  ) {
    const perDay = line.amount / data.absentDays;
    return `${name} (${data.absentDays} hari x ${formatIdr(perDay)})`;
  }

  return name;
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

function mimeToJsPdfFormat(mime: string): LoadedImage['format'] | null {
  if (mime === 'image/jpeg') return 'JPEG';
  if (mime === 'image/png') return 'PNG';
  if (mime === 'image/webp') return 'WEBP';
  return null;
}

async function loadImage(url?: string | null): Promise<LoadedImage | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    let format = mimeToJsPdfFormat(blob.type);
    let dataBlob = blob;

    // GIF / unknown → convert via canvas to PNG
    if (!format) {
      const objectUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Gagal memuat gambar'));
          el.src = objectUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx || !canvas.width || !canvas.height) return null;
        ctx.drawImage(img, 0, 0);
        const pngDataUrl = canvas.toDataURL('image/png');
        return {
          dataUrl: pngDataUrl,
          format: 'PNG',
          width: canvas.width,
          height: canvas.height,
        };
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Gagal membaca gambar'));
      reader.readAsDataURL(dataBlob);
    });

    const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () =>
        resolve({ width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
      img.onerror = () => reject(new Error('Gagal memuat dimensi gambar'));
      img.src = dataUrl;
    });

    return { dataUrl, format, width: dims.width, height: dims.height };
  } catch {
    return null;
  }
}

function fitImage(img: LoadedImage, maxW: number, maxH: number) {
  const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
  return { w: img.width * ratio, h: img.height * ratio };
}

/** Individual workspaces are stored as "Keuangan Pribadi {name}" — show name only on slip. */
function displayCompanyName(name: string) {
  return name.replace(/^Keuangan\s+Pribadi\s+/i, '').trim() || name;
}

function drawPayslipHeader(
  doc: jsPDF,
  opts: {
    brand: string;
    address?: string | null;
    phone?: string | null;
    periodLabel: string;
    payDateLabel: string;
    statusText?: string;
    logo: LoadedImage | null;
    pageW: number;
  }
) {
  const { brand, address, phone, periodLabel, payDateLabel, statusText, logo, pageW } = opts;
  const padX = 10;
  const displayBrand = displayCompanyName(brand);
  const contactBits = [address?.trim() || null, phone?.trim() ? `Telp. ${phone.trim()}` : null].filter(
    Boolean
  ) as string[];

  let textX = padX;
  let logoW = 0;
  let logoH = 0;

  if (logo) {
    const size = fitImage(logo, 20, 20);
    logoW = size.w;
    logoH = size.h;
    textX = padX + size.w + 5;
  }

  const brandMaxW = pageW - textX - 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  const brandLines = doc.splitTextToSize(displayBrand, brandMaxW) as string[];
  const brandLineH = 4.2;

  doc.setFontSize(7.5);
  const contactLineH = 3.6;
  const contactLines =
    contactBits.length > 0
      ? (doc.splitTextToSize(contactBits.join('  |  '), brandMaxW) as string[])
      : [];

  const textBlockH =
    brandLines.length * brandLineH +
    (contactLines.length ? 1 + contactLines.length * contactLineH : 8);
  const contentH = Math.max(logoH, textBlockH);
  const headerH = Math.max(32, contentH + 0);
  const headerTop = 10;

  // White header band
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, headerH, 'F');

  // Thin gray edge line
  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.25);
  doc.line(3, headerH, pageW, headerH);

  if (logo) {
    const logoY = headerTop + (contentH - logoH) / 2;
    doc.addImage(logo!.dataUrl, logo!.format, padX, logoY, logoW, logoH);
  }

  let textY = headerTop + Math.max(0, (contentH - textBlockH) / 2) + brandLineH - 1;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  for (let i = 0; i < brandLines.length; i += 1) {
    doc.text(brandLines[i], textX, textY + i * brandLineH);
  }

  if (contactLines.length > 0) {
    const contactY = textY + brandLines.length * brandLineH + 0;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    for (let i = 0; i < contactLines.length; i += 1) {
      doc.text(contactLines[i], textX, contactY + i * contactLineH);
    }
  }

  // Title row
  let y = headerH + 8;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('SLIP GAJI', padX, y);

  if (statusText) {
    const pill = statusText.toUpperCase();
    doc.setFontSize(7);
    const pillW = Math.max(18, doc.getTextWidth(pill) + 6);
    const pillX = pageW - padX - pillW;
    const pillY = y - 4.5;
    const isPaid = /dibayar|paid/i.test(statusText);
    if (isPaid) {
      doc.setFillColor(209, 250, 229);
      doc.setTextColor(6, 95, 70);
    } else {
      doc.setFillColor(241, 245, 249);
      doc.setTextColor(51, 65, 85);
    }
    doc.roundedRect(pillX, pillY, pillW, 5.5, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.text(pill, pillX + pillW / 2, pillY + 3.8, { align: 'center' });
  }

  y += 5;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(padX, y, pageW - padX, y);

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text('PERIODE', padX, y);
  doc.text('TANGGAL BAYAR', padX + 64, y);

  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(periodLabel, padX, y);
  doc.text(payDateLabel, padX + 64, y);

  return y + 6;
}

export async function exportPayslipPdf(data: PayslipData) {
  // A5 portrait: 148 x 210 mm
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a5' });
  const marginX = 10;
  const pageW = doc.internal.pageSize.getWidth();
  const contentWidth = pageW - marginX * 2;
  const brand = data.companyName?.trim() || 'AturCuan';
  const periodLabel = formatPeriod(data.period);
  const safeName = data.employeeName.replace(/[^\w\-]+/g, '_').slice(0, 40);

  const [logo, signature] = await Promise.all([
    loadImage(data.companyLogoUrl),
    loadImage(data.signatureUrl),
  ]);

  let cursorY = drawPayslipHeader(doc, {
    brand,
    address: data.companyAddress,
    phone: data.companyPhone,
    periodLabel,
    payDateLabel: formatPayDate(data.payDate),
    statusText: data.status ? statusLabel(data.status) : undefined,
    logo,
    pageW,
  });

  // Employee card
  const cardH = data.roleTitle ? 18 : 14;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginX, cursorY, contentWidth, cardH, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, cursorY, contentWidth, cardH, 2, 2, 'S');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(data.employeeName, marginX + 4, cursorY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const empMeta = [
    data.roleTitle?.trim() || null,
    `${payRateTypeLabel(data.payRateType)} - ${formatIdr(data.rateAmount)}`,
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(empMeta, marginX + 4, cursorY + (data.roleTitle ? 12 : 11), {
    maxWidth: contentWidth - 8,
  });

  cursorY += cardH + 5;
  doc.setTextColor(0);
  doc.setFont('helvetica', 'normal');

  const body: (string | { content: string; styles?: Record<string, unknown> })[][] = [
    ['Kehadiran', attendanceKeterangan(data), '-'],
    ['Upah pokok', unitSummary(data), formatIdr(data.earnedAmount)],
  ];

  for (const line of data.lines.filter((l) => l.kind === 'ALLOWANCE')) {
    body.push(['Tunjangan', lineKeterangan(line, data), formatIdr(line.amount)]);
  }
  body.push([
    '',
    { content: 'Penghasilan kotor', styles: { fontStyle: 'bold' } },
    { content: formatIdr(data.grossAmount), styles: { fontStyle: 'bold' } },
  ]);

  for (const line of data.lines.filter((l) => l.kind === 'DEDUCTION')) {
    body.push(['Potongan', lineKeterangan(line, data), formatIdr(-Math.abs(line.amount))]);
  }
  body.push(['', 'Total potongan', formatIdr(-Math.abs(data.deductionTotal))]);
  body.push([
    '',
    { content: 'Take-home / Netto', styles: { fontStyle: 'bold' } },
    { content: formatIdr(data.netAmount), styles: { fontStyle: 'bold' } },
  ]);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    tableWidth: contentWidth,
    head: [['Jenis', 'Keterangan', 'Jumlah']],
    body,
    styles: { fontSize: 8, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: contentWidth - 28 - 36 },
      2: { cellWidth: 36, halign: 'right' },
    },
  });

  let finalY =
    (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 40;
  finalY += 10;

  const sigBlockX = pageW - marginX - 50;

  doc.setFontSize(8);
  doc.setTextColor(80);
  doc.text('Mengetahui,', sigBlockX + 25, finalY, { align: 'center' });
  finalY += 4;

  if (signature) {
    const size = fitImage(signature, 42, 18);
    const sigX = sigBlockX + (50 - size.w) / 2;
    doc.addImage(signature.dataUrl, signature.format, sigX, finalY, size.w, size.h);
    finalY += size.h + 3;
  } else {
    finalY += 14;
  }

  doc.setTextColor(0);
  doc.setFontSize(8);
  if (data.signerName?.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.text(data.signerName.trim(), sigBlockX + 25, finalY, {
      align: 'center',
      maxWidth: 50,
    });
    finalY += 5;
  } else {
    doc.setFont('helvetica', 'normal');
    doc.text('(________________________)', sigBlockX + 25, finalY, { align: 'center' });
    finalY += 5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Dicetak dari AturCuan', marginX, Math.max(finalY + 10, 200));

  const blob = doc.output('blob');
  triggerDownload(blob, `slip-gaji-${safeName}-${data.period}.pdf`);
}
