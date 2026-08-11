/* eslint-disable @typescript-eslint/no-require-imports */
const { config: loadEnv } = require('dotenv');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

loadEnv({ path: '.env' });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const PLAN_PRESENTATIONS = [
  {
    plan: 'FREE',
    displayName: 'Free',
    tagline: 'Mulai catat belanja & sisihkan tabungan',
    badge: null,
    featuresJson: JSON.stringify([
      '100 transaksi/bulan',
      '2 rekening · 1 anggota',
      '4 kategori custom',
      '3 kantong alokasi',
      'Transfer antar rekening',
    ]),
    isVisible: true,
    isFeatured: false,
    sortOrder: 0,
  },
  {
    plan: 'BASIC',
    displayName: 'Starter',
    tagline: 'Lebih longgar untuk pribadi & usaha kecil',
    badge: null,
    featuresJson: JSON.stringify([
      '500 transaksi/bulan',
      '5 rekening · 1 anggota',
      '10 kategori custom',
      '4 kantong alokasi',
      'Export laporan',
      'Periode dashboard custom',
    ]),
    isVisible: true,
    isFeatured: false,
    sortOrder: 1,
  },
  {
    plan: 'PRO',
    displayName: 'Pro',
    tagline: 'Untuk UMKM aktif yang butuh laba marketplace',
    badge: 'Paling populer',
    featuresJson: JSON.stringify([
      'Transaksi unlimited',
      '10 rekening · 3 anggota',
      'Utang & piutang',
      'Talangan Antar Kantong',
      'Gaji karyawan & absensi',
      '1 toko marketplace & laporan laba',
      'Export, branding & tipe bisnis',
      'Coba gratis 30 hari',
    ]),
    isVisible: true,
    isFeatured: true,
    sortOrder: 2,
  },
  {
    plan: 'BUSINESS',
    displayName: 'Business',
    tagline: 'Multi workspace untuk beberapa usaha',
    badge: null,
    featuresJson: JSON.stringify([
      'Semua fitur Pro',
      'Rekening & anggota unlimited',
      'Kantong alokasi unlimited',
      'Hingga 3 workspace',
      'Multi-toko marketplace & prioritas support',
    ]),
    isVisible: true,
    isFeatured: false,
    sortOrder: 3,
  },
];

async function main() {
  const result = await prisma.planPresentation.createMany({
    data: PLAN_PRESENTATIONS,
    skipDuplicates: true,
  });
  console.log(`Plan presentations ready (${result.count} inserted).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
