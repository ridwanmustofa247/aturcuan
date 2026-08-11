/* eslint-disable @typescript-eslint/no-require-imports */
const { config: loadEnv } = require('dotenv');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

loadEnv({ path: '.env' });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const features = (enabled) => ({
  featureCustomDashboardPeriod: enabled.includes('custom_dashboard_period'),
  featureExportReports: enabled.includes('export_reports'),
  featureBusinessAccountType: enabled.includes('business_account_type'),
  featureCompanyBranding: enabled.includes('company_branding'),
  featureDebts: enabled.includes('debts'),
  featureInvoicing: enabled.includes('invoicing'),
  featurePayroll: enabled.includes('payroll'),
  featureWhatsapp: enabled.includes('whatsapp'),
  featureMarketplace: enabled.includes('marketplace'),
  featurePocketAdvances: enabled.includes('pocket_advances'),
});

const PRO_FEATURES = [
  'custom_dashboard_period',
  'export_reports',
  'business_account_type',
  'company_branding',
  'debts',
  'invoicing',
  'payroll',
  'whatsapp',
  'marketplace',
  'pocket_advances',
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
    ...features([]),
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
    ...features(['custom_dashboard_period', 'export_reports']),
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
    ...features(PRO_FEATURES),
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
    ...features(PRO_FEATURES),
  },
];

async function main() {
  await Promise.all(
    PLAN_ENTITLEMENTS.map((entitlement) =>
      prisma.planEntitlementConfig.upsert({
        where: { plan: entitlement.plan },
        update: entitlement,
        create: entitlement,
      })
    )
  );
  console.log(`Plan entitlements ready (${PLAN_ENTITLEMENTS.length} synchronized).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
