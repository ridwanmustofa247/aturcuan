const { PrismaClient } = require('@prisma/client');
const { PrismaBetterSqlite3 } = require('@prisma/adapter-better-sqlite3');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

async function main() {
  const dbPath = path.resolve('./prisma/dev.db');
  console.log('DB path:', dbPath, 'exists:', fs.existsSync(dbPath));

  console.log('\n=== 1) SQLite PRAGMA table_info(Company) ===');
  const raw = new Database(dbPath);
  try {
    const cols = raw.prepare('PRAGMA table_info(Company)').all();
    console.log(JSON.stringify(cols, null, 2));
    const hasLogo = cols.some((c) => c.name === 'logo');
    console.log('Company has logo column:', hasLogo);
  } catch (e) {
    console.error('PRAGMA FAILED FULL STACK:');
    console.error(e);
    if (e.stack) console.error(e.stack);
  }

  console.log('\n=== 2) Prisma generated schema Company ===');
  try {
    const schemaPrisma = fs.readFileSync('./node_modules/.prisma/client/schema.prisma', 'utf8');
    const m = schemaPrisma.match(/model Company \{[\s\S]*?\n\}/);
    console.log(m ? m[0] : 'no Company in generated schema');
  } catch (e) {
    console.error(e.stack || e);
  }

  console.log('\n=== 3) Reproduce dashboard Prisma queries ===');
  const adapter = new PrismaBetterSqlite3({ url: 'file:./prisma/dev.db' });
  const prisma = new PrismaClient({ adapter });

  try {
    const companies = await prisma.company.findMany({ take: 5, select: { id: true, name: true } });
    console.log('companies:', companies);
    const companyId = companies[0] && companies[0].id;
    if (!companyId) {
      console.log('No company rows; cannot continue full repro');
      await prisma.$disconnect();
      raw.close();
      return;
    }

    console.log('\n--- company with logo select ---');
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true, address: true, phone: true, logo: true },
    });
    console.log('company:', company);

    const now = new Date();
    const currentPeriod = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

    console.log('\n--- budgetAllocation orderBy allocationCategory.sortOrder ---');
    const allocations = await prisma.budgetAllocation.findMany({
      where: { companyId, period: currentPeriod },
      include: { allocationCategory: true },
      orderBy: { allocationCategory: { sortOrder: 'asc' } },
    });
    console.log('allocations count:', allocations.length);

    console.log('\n--- computeAccountBalances equivalent ---');
    const accounts = await prisma.account.findMany({ where: { companyId }, orderBy: { name: 'asc' } });
    const [incomeByAccount, expenseByAccount, transferInByAccount, transferOutByAccount] =
      await Promise.all([
        prisma.transaction.groupBy({
          by: ['accountId'],
          where: { companyId, type: 'INCOME', accountId: { not: null } },
          _sum: { amount: true },
        }),
        prisma.transaction.groupBy({
          by: ['accountId'],
          where: { companyId, type: 'EXPENSE', accountId: { not: null } },
          _sum: { amount: true },
        }),
        prisma.accountTransfer.groupBy({
          by: ['toAccountId'],
          where: { companyId },
          _sum: { amount: true },
        }),
        prisma.accountTransfer.groupBy({
          by: ['fromAccountId'],
          where: { companyId },
          _sum: { amount: true },
        }),
      ]);
    console.log('accounts:', accounts.length, 'income groups:', incomeByAccount.length, 'expense groups:', expenseByAccount.length);

    console.log('\n--- recent transactions with account include ---');
    const recentTxs = await prisma.transaction.findMany({
      where: { companyId },
      orderBy: { date: 'desc' },
      take: 8,
      include: { category: true, account: true },
    });
    console.log('recentTxs:', recentTxs.length);
    console.log('\nALL QUERIES SUCCEEDED');
  } catch (error) {
    console.error('\n*** REPRO FAILED — FULL ERROR ***');
    console.error(error);
    if (error && error.stack) {
      console.error('\n*** FULL STACK ***');
      console.error(error.stack);
    }
    if (error && error.meta) {
      console.error('\n*** META ***');
      console.error(JSON.stringify(error.meta, null, 2));
    }
    if (error && error.cause) {
      console.error('\n*** CAUSE ***');
      console.error(error.cause);
      if (error.cause.stack) console.error(error.cause.stack);
    }
  } finally {
    await prisma.$disconnect().catch(() => {});
    try { raw.close(); } catch (_) {}
  }
}

main().catch((e) => {
  console.error('UNCAUGHT FULL STACK:');
  console.error(e);
  if (e.stack) console.error(e.stack);
  process.exit(1);
});
