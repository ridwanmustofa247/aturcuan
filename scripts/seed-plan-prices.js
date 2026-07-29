/* eslint-disable @typescript-eslint/no-require-imports */
const { config: loadEnv } = require('dotenv');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

loadEnv({ path: '.env' });
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const result = await prisma.planPriceVersion.createMany({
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
  console.log(`Plan prices ready (${result.count} inserted).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
