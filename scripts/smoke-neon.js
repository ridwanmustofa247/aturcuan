const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL missing');
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  try {
    const [users, companies, transactions] = await Promise.all([
      prisma.user.count(),
      prisma.company.count(),
      prisma.transaction.count(),
    ]);
    console.log(`SMOKE_OK users=${users} companies=${companies} transactions=${transactions}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('SMOKE_FAIL', err.message);
  process.exit(1);
});
