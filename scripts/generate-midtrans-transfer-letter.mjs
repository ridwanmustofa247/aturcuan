/**
 * Generate Midtrans additional-document letter explaining the Transfer feature.
 * Usage: node scripts/generate-midtrans-transfer-letter.mjs
 */
import { jsPDF } from 'jspdf';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = join(__dirname, '..', 'docs', 'midtrans', 'Penjelasan-Fitur-Transfer-AturCuan.pdf');

const businessName = 'AturCuan';
const legalName = 'PT AturCuan Digital Indonesia';
const website = 'https://aturcuan.com';
const email = 'support@aturcuan.com';
const phone = '021-50886600';
const address = 'Jakarta, Indonesia';
const dateLabel = new Date().toLocaleDateString('id-ID', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

mkdirSync(dirname(outPath), { recursive: true });

const doc = new jsPDF({ unit: 'mm', format: 'a4' });
const pageW = doc.internal.pageSize.getWidth();
const marginX = 20;
const contentW = pageW - marginX * 2;
let y = 22;

function ensureSpace(needed) {
  if (y + needed > 280) {
    doc.addPage();
    y = 22;
  }
}

function heading(text) {
  ensureSpace(12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 20, 20);
  doc.text(text, marginX, y);
  y += 7;
}

function paragraph(text) {
  ensureSpace(16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 30, 30);
  const lines = doc.splitTextToSize(text, contentW);
  doc.text(lines, marginX, y);
  y += lines.length * 5.2 + 3;
}

function bullet(text) {
  ensureSpace(10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 30, 30);
  const lines = doc.splitTextToSize(text, contentW - 8);
  doc.text('•', marginX, y);
  doc.text(lines, marginX + 6, y);
  y += lines.length * 5.2 + 2;
}

function kv(label, value) {
  ensureSpace(8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`${label}:`, marginX, y);
  doc.setFont('helvetica', 'normal');
  doc.text(value, marginX + 42, y);
  y += 6;
}

// Header
doc.setFont('helvetica', 'bold');
doc.setFontSize(14);
doc.setTextColor(15, 15, 15);
doc.text(businessName, marginX, y);
y += 6;
doc.setFont('helvetica', 'normal');
doc.setFontSize(9.5);
doc.setTextColor(80, 80, 80);
doc.text(legalName, marginX, y);
y += 5;
doc.text(`${address}  |  ${email}  |  ${phone}`, marginX, y);
y += 5;
doc.text(website, marginX, y);
y += 4;
doc.setDrawColor(180, 180, 180);
doc.line(marginX, y, pageW - marginX, y);
y += 10;

doc.setFont('helvetica', 'bold');
doc.setFontSize(13);
doc.setTextColor(15, 15, 15);
const title = 'PENJELASAN FITUR TRANSFER';
doc.text(title, pageW / 2, y, { align: 'center' });
y += 6;
doc.setFontSize(11);
doc.text('(Dokumen Tambahan — Verifikasi Bisnis Midtrans)', pageW / 2, y, {
  align: 'center',
});
y += 10;

doc.setFont('helvetica', 'normal');
doc.setFontSize(10.5);
doc.text(`Jakarta, ${dateLabel}`, marginX, y);
y += 8;

paragraph('Kepada Yth.');
doc.setFont('helvetica', 'bold');
doc.text('Tim Risk / Onboarding Midtrans', marginX, y);
y += 6;
paragraph('Dengan hormat,');

paragraph(
  `Bersama ini kami menyampaikan penjelasan terkait catatan Midtrans mengenai fitur "Transfer" yang tersedia pada website ${businessName} (${website}).`
);

heading('1. Identitas Bisnis');
kv('Nama produk', businessName);
kv('Nama legal', legalName);
kv('Website', website);
kv('Email', email);
kv('Telepon', phone);
kv('Alamat', address);
y += 2;

heading('2. Jawaban atas Pertanyaan Midtrans');
paragraph(
  'Pertanyaan Midtrans: "Mohon informasikan terkait fitur Transfer yang tersedia pada website. Apakah fitur tersebut digunakan untuk menyediakan layanan transfer dana kepada pengguna?"'
);
paragraph(
  'Jawaban: TIDAK. Fitur Transfer pada AturCuan TIDAK digunakan untuk menyediakan layanan transfer dana kepada pengguna, pihak ketiga, atau antar pengguna.'
);

heading('3. Apa Arti Fitur Transfer di AturCuan');
paragraph(
  'AturCuan adalah aplikasi pencatatan keuangan (bookkeeping / cash management) untuk UMKM dan individu. Fitur Transfer hanya berfungsi sebagai pencatatan internal perpindahan saldo antar rekening/akun kas yang dimiliki oleh pemilik usaha yang sama.'
);
paragraph('Contoh penggunaan yang sah di dalam aplikasi:');
bullet('Pencatatan pemindahan uang dari rekening BCA milik usaha ke kas tunai milik usaha yang sama.');
bullet('Pencatatan pemindahan antar kantong/rekening internal untuk alokasi anggaran usaha.');
bullet('Penyesuaian saldo antar akun pencatatan agar laporan keuangan akurat.');
y += 1;
paragraph(
  'Dengan demikian, fitur ini setara dengan jurnal internal "transfer antar akun", bukan layanan pengiriman dana (remittance), payment outbound, atau money transfer service.'
);

heading('4. Yang Tidak Disediakan oleh Fitur Transfer');
bullet('Transfer dana antar pengguna (P2P).');
bullet('Layanan remittance / kirim uang ke rekening bank pihak ketiga atas nama pengguna.');
bullet('Top-up e-wallet untuk orang lain.');
bullet('Disbursement / payout sebagai layanan keuangan kepada end-user.');
bullet('Dompet elektronik atau penyimpanan dana milik pengguna untuk ditransfer ke pihak lain.');

heading('5. Penggunaan Midtrans');
paragraph(
  'Integrasi Midtrans pada AturCuan digunakan untuk menerima pembayaran langganan / billing dari pelanggan AturCuan (pembayaran masuk ke merchant). Midtrans tidak digunakan untuk mengeksekusi fitur Transfer antar rekening internal pengguna.'
);

heading('6. Pernyataan');
paragraph(
  `Dengan ini kami menyatakan bahwa penjelasan di atas adalah benar dan sesuai dengan fungsi produk ${businessName}. Apabila diperlukan klarifikasi tambahan, kami siap memberikan informasi atau demo lebih lanjut.`
);

y += 6;
paragraph('Hormat kami,');
y += 14;
doc.setFont('helvetica', 'bold');
doc.setFontSize(10.5);
doc.text(legalName, marginX, y);
y += 5;
doc.setFont('helvetica', 'normal');
doc.text(`Produk: ${businessName}`, marginX, y);
y += 5;
doc.text(`Kontak: ${email}`, marginX, y);

y += 14;
doc.setFontSize(8.5);
doc.setTextColor(110, 110, 110);
const footer = doc.splitTextToSize(
  'Dokumen ini dibuat untuk keperluan kelengkapan data tambahan onboarding Midtrans terkait klarifikasi fitur Transfer.',
  contentW
);
doc.text(footer, marginX, y);

doc.save(outPath);
console.log(`Created: ${outPath}`);
