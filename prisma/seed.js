/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const bcrypt = require('bcryptjs');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set');
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Operasional', type: 'EXPENSE', icon: 'Building2', color: '#3b82f6' },
  { name: 'Gaji & SDM', type: 'EXPENSE', icon: 'Users', color: '#8b5cf6' },
  { name: 'Bahan Baku', type: 'EXPENSE', icon: 'Package', color: '#f59e0b' },
  { name: 'Marketing', type: 'EXPENSE', icon: 'Megaphone', color: '#ec4899' },
  { name: 'Pajak & Legal', type: 'EXPENSE', icon: 'FileText', color: '#ef4444' },
  { name: 'Transportasi', type: 'EXPENSE', icon: 'Truck', color: '#06b6d4' },
  { name: 'Lain-lain', type: 'EXPENSE', icon: 'MoreHorizontal', color: '#6b7280' },
];

const DEFAULT_INCOME_CATEGORIES = [
  { name: 'Penjualan Produk', type: 'INCOME', icon: 'ShoppingBag', color: '#10b981' },
  { name: 'Jasa / Layanan', type: 'INCOME', icon: 'Briefcase', color: '#14b8a6' },
  { name: 'Investasi', type: 'INCOME', icon: 'TrendingUp', color: '#22c55e' },
  { name: 'Pendapatan Lain', type: 'INCOME', icon: 'Plus', color: '#84cc16' },
];

const DEFAULT_ACCOUNTS = [
  { name: 'Kas', type: 'CASH', initialBalance: 5000000, color: '#10b981' },
  { name: 'Rekening Bank', type: 'BANK', initialBalance: 15000000, color: '#3b82f6' },
];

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

const PLAN_ENTITLEMENTS = [
  {
    plan: 'FREE',
    transactionsPerMonth: 100,
    maxAccounts: 2,
    maxMembers: 1,
    maxCustomCategories: 4,
    maxAllocationCategories: 3,
    maxMarketplaceConnections: 0,
    maxCompaniesOwned: 1,
    featureCustomDashboardPeriod: false,
    featureExportReports: false,
    featureBusinessAccountType: false,
    featureCompanyBranding: false,
    featureDebts: false,
    featureInvoicing: false,
    featurePayroll: false,
    featureWhatsapp: false,
    featureMarketplace: false,
    featurePocketAdvances: false,
  },
  {
    plan: 'BASIC',
    transactionsPerMonth: 500,
    maxAccounts: 5,
    maxMembers: 1,
    maxCustomCategories: 10,
    maxAllocationCategories: 4,
    maxMarketplaceConnections: 0,
    maxCompaniesOwned: 1,
    featureCustomDashboardPeriod: true,
    featureExportReports: true,
    featureBusinessAccountType: false,
    featureCompanyBranding: false,
    featureDebts: false,
    featureInvoicing: false,
    featurePayroll: false,
    featureWhatsapp: false,
    featureMarketplace: false,
    featurePocketAdvances: false,
  },
  {
    plan: 'PRO',
    transactionsPerMonth: null,
    maxAccounts: 10,
    maxMembers: 3,
    maxCustomCategories: null,
    maxAllocationCategories: 5,
    maxMarketplaceConnections: 1,
    maxCompaniesOwned: 1,
    featureCustomDashboardPeriod: true,
    featureExportReports: true,
    featureBusinessAccountType: true,
    featureCompanyBranding: true,
    featureDebts: true,
    featureInvoicing: true,
    featurePayroll: true,
    featureWhatsapp: true,
    featureMarketplace: true,
    featurePocketAdvances: true,
  },
  {
    plan: 'BUSINESS',
    transactionsPerMonth: null,
    maxAccounts: null,
    maxMembers: null,
    maxCustomCategories: null,
    maxAllocationCategories: null,
    maxMarketplaceConnections: null,
    maxCompaniesOwned: 3,
    featureCustomDashboardPeriod: true,
    featureExportReports: true,
    featureBusinessAccountType: true,
    featureCompanyBranding: true,
    featureDebts: true,
    featureInvoicing: true,
    featurePayroll: true,
    featureWhatsapp: true,
    featureMarketplace: true,
    featurePocketAdvances: true,
  },
];

async function main() {
  console.log('🌱 Seeding database...');

  const hashedPassword = await bcrypt.hash('demo1234', 10);

  const user = await prisma.user.upsert({
    where: { email: 'demo@aturcuan.com' },
    update: {},
    create: {
      email: 'demo@aturcuan.com',
      password: hashedPassword,
      name: 'Demo User',
    },
  });

  await prisma.planPriceVersion.createMany({
    data: [
      {
        plan: 'BASIC',
        monthlyAmount: 29000,
        yearlyAmount: 290000,
        effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
      },
      {
        plan: 'PRO',
        monthlyAmount: 79000,
        yearlyAmount: 790000,
        effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
      },
      {
        plan: 'BUSINESS',
        monthlyAmount: 199000,
        yearlyAmount: 1990000,
        effectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
      },
    ],
    skipDuplicates: true,
  });

  await prisma.planPresentation.createMany({
    data: PLAN_PRESENTATIONS,
    skipDuplicates: true,
  });

  await Promise.all(
    PLAN_ENTITLEMENTS.map((entitlement) =>
      prisma.planEntitlementConfig.upsert({
        where: { plan: entitlement.plan },
        update: entitlement,
        create: entitlement,
      })
    )
  );

  const company = await prisma.company.create({
    data: {
      name: 'Toko Sejahtera',
      address: 'Jl. Merdeka No. 123, Jakarta',
      phone: '081234567890',
      fiscalYearStart: 1,
    },
  });

  await prisma.member.create({
    data: {
      userId: user.id,
      companyId: company.id,
      role: 'OWNER',
    },
  });

  const allCategories = [...DEFAULT_INCOME_CATEGORIES, ...DEFAULT_EXPENSE_CATEGORIES];
  const createdCategories = [];

  for (const cat of allCategories) {
    const created = await prisma.category.create({
      data: { ...cat, companyId: company.id },
    });
    createdCategories.push(created);
  }

  const createdAccounts = [];
  for (const acc of DEFAULT_ACCOUNTS) {
    const created = await prisma.account.create({
      data: { ...acc, companyId: company.id },
    });
    createdAccounts.push(created);
  }

  const kasAccount = createdAccounts.find((a) => a.name === 'Kas');
  const bankAccount = createdAccounts.find((a) => a.name === 'Rekening Bank');

  const allocationDefs = [
    { name: 'Operasional', color: '#3b82f6', icon: 'Building2', sortOrder: 0, accountId: kasAccount.id, sharePercent: 60 },
    { name: 'Gaji & SDM', color: '#8b5cf6', icon: 'Users', sortOrder: 1, accountId: kasAccount.id, sharePercent: 40 },
    { name: 'Bahan Baku', color: '#f59e0b', icon: 'Package', sortOrder: 2, accountId: bankAccount.id, sharePercent: 40 },
    { name: 'Tabungan', color: '#10b981', icon: 'PiggyBank', sortOrder: 3, accountId: bankAccount.id, sharePercent: 40 },
    { name: 'Lain-lain', color: '#6b7280', icon: 'MoreHorizontal', sortOrder: 4, accountId: bankAccount.id, sharePercent: 20 },
  ];

  const createdAllocationCategories = [];
  for (const cat of allocationDefs) {
    const created = await prisma.allocationCategory.create({
      data: {
        name: cat.name,
        color: cat.color,
        icon: cat.icon,
        sortOrder: cat.sortOrder,
        kind: 'USER',
        sharePercent: cat.sharePercent,
        accountId: cat.accountId,
        companyId: company.id,
      },
    });
    createdAllocationCategories.push(created);
  }

  const now = new Date();
  const incomeCategories = createdCategories.filter((c) => c.type === 'INCOME');
  const expenseCategories = createdCategories.filter((c) => c.type === 'EXPENSE');

  for (let monthOffset = 5; monthOffset >= 0; monthOffset--) {
    const month = new Date(now.getFullYear(), now.getMonth() - monthOffset, 1);

    const baseIncome = 15000000 + Math.random() * 10000000;
    for (let i = 0; i < 8; i++) {
      const day = Math.floor(Math.random() * 28) + 1;
      const cat = incomeCategories[Math.floor(Math.random() * incomeCategories.length)];
      await prisma.transaction.create({
        data: {
          date: new Date(month.getFullYear(), month.getMonth(), day),
          amount: Math.round((baseIncome / 8 + (Math.random() - 0.5) * 2000000) / 1000) * 1000,
          description: `${cat.name} - ${month.toLocaleString('id-ID', { month: 'long' })} #${i + 1}`,
          type: 'INCOME',
          categoryId: cat.id,
          accountId: Math.random() > 0.3 ? kasAccount.id : bankAccount.id,
          companyId: company.id,
          createdById: user.id,
        },
      });
    }

    const baseExpense = 10000000 + Math.random() * 5000000;
    for (let i = 0; i < 12; i++) {
      const day = Math.floor(Math.random() * 28) + 1;
      const cat = expenseCategories[Math.floor(Math.random() * expenseCategories.length)];
      await prisma.transaction.create({
        data: {
          date: new Date(month.getFullYear(), month.getMonth(), day),
          amount: Math.round((baseExpense / 12 + (Math.random() - 0.5) * 1000000) / 1000) * 1000,
          description: `${cat.name} - ${month.toLocaleString('id-ID', { month: 'long' })} #${i + 1}`,
          type: 'EXPENSE',
          categoryId: cat.id,
          accountId: Math.random() > 0.5 ? kasAccount.id : bankAccount.id,
          companyId: company.id,
          createdById: user.id,
        },
      });
    }
  }

  const currentPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const budgetAllocations = [
    { name: 'Operasional', percentage: 25 },
    { name: 'Gaji & SDM', percentage: 30 },
    { name: 'Bahan Baku', percentage: 20 },
    { name: 'Tabungan', percentage: 15 },
    { name: 'Lain-lain', percentage: 10 },
  ];

  for (const alloc of budgetAllocations) {
    const cat = createdAllocationCategories.find((c) => c.name === alloc.name);
    if (cat) {
      await prisma.budgetAllocation.create({
        data: {
          allocationCategoryId: cat.id,
          companyId: company.id,
          percentage: alloc.percentage,
          period: currentPeriod,
        },
      });
    }
  }

  await prisma.accountTransfer.create({
    data: {
      date: new Date(now.getFullYear(), now.getMonth(), 5),
      amount: 2000000,
      description: 'Setor tunai ke bank',
      fromAccountId: kasAccount.id,
      toAccountId: bankAccount.id,
      companyId: company.id,
      createdById: user.id,
    },
  });

  console.log('✅ Seed completed!');
  console.log(`📧 Demo login: demo@aturcuan.com / demo1234`);
  console.log(`🏢 Company: ${company.name}`);
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
