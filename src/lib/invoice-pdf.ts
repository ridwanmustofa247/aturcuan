import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export type SerializedInvoiceDetail = {
  invoiceNumber: string;
  status: string;
  issueDate: string;
  dueDate: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string | null;
  customerAddress: string | null;
  customerTaxId: string | null;
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: string;
  notes: string | null;
  terms: string | null;
  company: {
    name: string;
    address: string | null;
    phone: string | null;
  };
  items: Array<{
    lineNumber: number;
    productName: string;
    productSku: string | null;
    description: string | null;
    unit: string | null;
    quantity: string;
    unitPrice: string;
    discountAmount: string;
    taxRate: string;
    taxAmount: string;
    lineTotal: string;
  }>;
};

const EMERALD: [number, number, number] = [5, 150, 105];
const DARK: [number, number, number] = [17, 24, 39];
const MUTED: [number, number, number] = [107, 114, 128];
const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  SENT: 'Terkirim',
  PARTIAL: 'Dibayar sebagian',
  PAID: 'Lunas',
  OVERDUE: 'Jatuh tempo',
  CANCELED: 'Dibatalkan',
};

/** Formats a serialized decimal without converting it to an imprecise JS number. */
export function formatIdrExact(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new Error('Nominal invoice tidak valid');
  const negative = match[1] === '-';
  const integer = match[2].replace(/^0+(?=\d)/, '');
  const fraction = (match[3] || '').padEnd(1, '0');
  const rounded = BigInt(integer) + (fraction[0] >= '5' ? BigInt(1) : BigInt(0));
  const grouped = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}Rp${grouped}`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value));
}

function formatQuantity(value: string) {
  const [integer, fraction = ''] = value.split('.');
  const trimmed = fraction.replace(/0+$/, '');
  return `${integer}${trimmed ? `,${trimmed}` : ''}`;
}

function safeFilename(value: string) {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, '-');
}

export function createInvoicePdf(invoice: SerializedInvoiceDetail) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;

  doc.setFillColor(...EMERALD);
  doc.rect(0, 0, pageWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...DARK);
  doc.text(invoice.company.name, margin, 21);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  const companyLines = [invoice.company.address, invoice.company.phone].filter(
    (line): line is string => Boolean(line)
  );
  doc.text(companyLines, margin, 27);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...EMERALD);
  doc.text('INVOICE', pageWidth - margin, 20, { align: 'right' });
  doc.setFontSize(10);
  doc.setTextColor(...DARK);
  doc.text(invoice.invoiceNumber, pageWidth - margin, 27, { align: 'right' });

  const metaY = Math.max(39, 29 + companyLines.length * 4);
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, metaY, pageWidth - margin, metaY);

  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text('DITAGIHKAN KEPADA', margin, metaY + 8);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...DARK);
  doc.text(invoice.customerName, margin, metaY + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const customerLines = [
    invoice.customerEmail,
    invoice.customerPhone,
    invoice.customerAddress,
    invoice.customerTaxId ? `NPWP/NIK: ${invoice.customerTaxId}` : null,
  ].filter((line): line is string => Boolean(line));
  doc.text(customerLines, margin, metaY + 19, { maxWidth: 92 });

  const detailX = pageWidth - margin - 62;
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text('Tanggal terbit', detailX, metaY + 8);
  doc.text('Jatuh tempo', detailX, metaY + 14);
  doc.text('Status', detailX, metaY + 20);
  doc.setTextColor(...DARK);
  doc.text(formatDate(invoice.issueDate), pageWidth - margin, metaY + 8, { align: 'right' });
  doc.text(formatDate(invoice.dueDate), pageWidth - margin, metaY + 14, { align: 'right' });
  doc.text(STATUS_LABELS[invoice.status] || invoice.status, pageWidth - margin, metaY + 20, {
    align: 'right',
  });

  const tableY = Math.max(metaY + 28, metaY + 22 + customerLines.length * 4);
  autoTable(doc, {
    startY: tableY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [['Item', 'Jumlah', 'Harga', 'Diskon', 'Pajak', 'Total']],
    body: invoice.items.map((item) => [
      [
        item.productName,
        item.productSku ? `SKU: ${item.productSku}` : '',
        item.description || '',
      ]
        .filter(Boolean)
        .join('\n'),
      `${formatQuantity(item.quantity)}${item.unit ? ` ${item.unit}` : ''}`,
      formatIdrExact(item.unitPrice),
      formatIdrExact(item.discountAmount),
      `${formatQuantity(item.taxRate)}%\n${formatIdrExact(item.taxAmount)}`,
      formatIdrExact(item.lineTotal),
    ]),
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.2, valign: 'top' },
    headStyles: { fillColor: EMERALD, textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 58 },
      1: { cellWidth: 20, halign: 'right' },
      2: { cellWidth: 28, halign: 'right' },
      3: { cellWidth: 25, halign: 'right' },
      4: { cellWidth: 25, halign: 'right' },
      5: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
    },
  });

  const tableResult = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  let y = (tableResult.lastAutoTable?.finalY ?? tableY) + 7;
  const ensureSpace = (needed: number) => {
    if (y + needed <= 278) return;
    doc.addPage();
    y = 18;
  };

  ensureSpace(42);
  const summaryX = pageWidth - margin - 72;
  const summaryRows: Array<[string, string, boolean?]> = [
    ['Subtotal', formatIdrExact(invoice.subtotal)],
    ['Diskon', `-${formatIdrExact(invoice.discountAmount)}`],
    ['Pajak', formatIdrExact(invoice.taxAmount)],
    ['Total', formatIdrExact(invoice.totalAmount), true],
    ['Dibayar', `-${formatIdrExact(invoice.paidAmount)}`],
    ['Sisa tagihan', formatIdrExact(invoice.balanceDue), true],
  ];
  summaryRows.forEach(([label, value, strong]) => {
    doc.setFont('helvetica', strong ? 'bold' : 'normal');
    doc.setFontSize(strong ? 9.5 : 8.5);
    doc.setTextColor(...(strong ? DARK : MUTED));
    doc.text(label, summaryX, y);
    doc.setTextColor(...DARK);
    doc.text(value, pageWidth - margin, y, { align: 'right' });
    y += strong ? 7 : 5.5;
  });

  const addSection = (title: string, content: string | null) => {
    if (!content) return;
    const lines = doc.splitTextToSize(content, pageWidth - margin * 2) as string[];
    ensureSpace(12 + lines.length * 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...DARK);
    doc.text(title, margin, y + 3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...MUTED);
    doc.text(lines, margin, y + 9);
    y += 12 + lines.length * 4;
  };
  y += 3;
  addSection('Catatan', invoice.notes);
  addSection('Syarat pembayaran', invoice.terms);

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(
      `${invoice.company.name} • ${invoice.invoiceNumber}`,
      margin,
      doc.internal.pageSize.getHeight() - 8
    );
    doc.text(
      `Halaman ${page} dari ${pageCount}`,
      pageWidth - margin,
      doc.internal.pageSize.getHeight() - 8,
      { align: 'right' }
    );
  }
  return doc;
}

export function downloadInvoicePdf(invoice: SerializedInvoiceDetail) {
  createInvoicePdf(invoice).save(`${safeFilename(invoice.invoiceNumber)}.pdf`);
}

export function printInvoicePdf(invoice: SerializedInvoiceDetail) {
  const doc = createInvoicePdf(invoice);
  doc.autoPrint();
  const url = doc.output('bloburl');
  const popup = window.open(url, '_blank', 'noopener,noreferrer');
  if (!popup) throw new Error('Izinkan pop-up browser untuk mencetak invoice');
}
