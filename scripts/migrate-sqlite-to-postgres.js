/**
 * Copy data from a SQLite file into PostgreSQL (DATABASE_URL).
 *
 * Usage:
 *   set DATABASE_URL=postgresql://...
 *   npm run db:push
 *   npm run db:migrate:sqlite -- [--sqlite path/to/dev.db]
 *
 * Safe to re-run: uses createMany({ skipDuplicates: true }).
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');

const BOOLEAN_FIELDS = new Set([
  'isSuperAdmin',
  'adminAccessEnabled',
  'twoFactorEnabled',
]);

const DATE_FIELDS = new Set([
  'emailVerified',
  'emailVerifyExpires',
  'passwordResetExpires',
  'twoFactorExpires',
  'twoFactorSensitiveUntil',
  'twoFactorVerifiedAt',
  'createdAt',
  'updatedAt',
  'lastActiveAt',
  'revokedAt',
  'pairingExpiresAt',
  'verifiedAt',
  'expiresAt',
  'currentPeriodEnd',
  'trialEndsAt',
  'trialUsedAt',
  'date',
  'issueDate',
  'dueDate',
]);

/** Parent → child order so FKs succeed. */
const TABLES = [
  { table: 'User', model: 'user' },
  { table: 'Company', model: 'company' },
  { table: 'DeviceSession', model: 'deviceSession' },
  { table: 'Member', model: 'member' },
  { table: 'Subscription', model: 'subscription' },
  { table: 'Category', model: 'category' },
  { table: 'Account', model: 'account' },
  { table: 'AllocationCategory', model: 'allocationCategory' },
  { table: 'AllocationExpenseCategory', model: 'allocationExpenseCategory' },
  { table: 'BudgetAllocation', model: 'budgetAllocation' },
  { table: 'Contact', model: 'contact' },
  { table: 'WhatsAppLink', model: 'whatsAppLink' },
  { table: 'WhatsAppSession', model: 'whatsAppSession' },
  { table: 'Transaction', model: 'transaction' },
  { table: 'AccountTransfer', model: 'accountTransfer' },
  { table: 'AllocationLedger', model: 'allocationLedger' },
  { table: 'Debt', model: 'debt' },
  { table: 'DebtInstallment', model: 'debtInstallment' },
  { table: 'DebtPayment', model: 'debtPayment' },
];

function parseArgs(argv) {
  let sqlitePath = path.resolve('prisma/dev.db');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--sqlite' && argv[i + 1]) {
      sqlitePath = path.resolve(argv[i + 1]);
      i++;
    }
  }
  return { sqlitePath };
}

function coerceRow(row) {
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null || value === undefined) {
      out[key] = null;
      continue;
    }
    if (BOOLEAN_FIELDS.has(key)) {
      out[key] = value === 1 || value === true || value === '1';
      continue;
    }
    if (DATE_FIELDS.has(key)) {
      out[key] = value instanceof Date ? value : new Date(value);
      continue;
    }
    out[key] = value;
  }
  return out;
}

async function countPg(prisma, model) {
  return prisma[model].count();
}

async function main() {
  const { sqlitePath } = parseArgs(process.argv.slice(2));
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  if (!fs.existsSync(sqlitePath)) {
    console.error(`SQLite file not found: ${sqlitePath}`);
    process.exit(1);
  }

  console.log(`Source SQLite: ${sqlitePath}`);
  console.log(`Target Postgres: ${databaseUrl.replace(/:[^:@/]+@/, ':***@')}`);

  const sqlite = new Database(sqlitePath, { readonly: true });
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });

  const summary = [];

  try {
    for (const { table, model } of TABLES) {
      const rows = sqlite.prepare(`SELECT * FROM "${table}"`).all().map(coerceRow);
      const before = await countPg(prisma, model);

      if (rows.length === 0) {
        console.log(`— ${table}: 0 rows (skip)`);
        summary.push({ table, sqlite: 0, postgres: before, inserted: 0 });
        continue;
      }

      // Batch to avoid oversized payloads
      const BATCH = 200;
      let inserted = 0;
      for (let i = 0; i < rows.length; i += BATCH) {
        const chunk = rows.slice(i, i + BATCH);
        const result = await prisma[model].createMany({
          data: chunk,
          skipDuplicates: true,
        });
        inserted += result.count;
      }

      const after = await countPg(prisma, model);
      console.log(
        `✓ ${table}: sqlite=${rows.length} pg_before=${before} inserted=${inserted} pg_after=${after}`
      );
      summary.push({
        table,
        sqlite: rows.length,
        postgres: after,
        inserted,
      });
    }

    console.log('\n=== Verification ===');
    let ok = true;
    for (const row of summary) {
      const match = row.sqlite === row.postgres;
      if (!match) ok = false;
      console.log(
        `${match ? 'OK' : 'MISMATCH'} ${row.table}: sqlite=${row.sqlite} postgres=${row.postgres}`
      );
    }

    if (!ok) {
      console.error('\nRow counts do not match. Investigate before cutover.');
      process.exitCode = 2;
    } else {
      console.log('\nAll table counts match.');
    }
  } finally {
    sqlite.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
