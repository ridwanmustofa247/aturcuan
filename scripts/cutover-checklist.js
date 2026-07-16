/**
 * Cutover checklist helper (read-only guidance + local backup reminder).
 *
 * Does not deploy. Prints the steps to finish Postgres cutover safely
 * (Supabase or Neon).
 */
const fs = require('fs');
const path = require('path');

const backupDir = path.resolve('prisma/backups');
const localDb = path.resolve('prisma/dev.db');

console.log('=== PostgreSQL cutover checklist ===\n');

if (fs.existsSync(localDb)) {
  console.log(`[ok] Local SQLite exists: ${localDb}`);
} else {
  console.log(`[!] Local prisma/dev.db missing — copy production SQLite here or pass --sqlite to migrate.`);
}

if (fs.existsSync(backupDir)) {
  const backups = fs.readdirSync(backupDir).filter((f) => f.includes('dev.db'));
  console.log(`[ok] Backups in prisma/backups: ${backups.length}`);
  backups.slice(-5).forEach((f) => console.log(`     - ${f}`));
} else {
  console.log('[!] No prisma/backups yet — copy production dev.db before cutover.');
}

if (process.env.DATABASE_URL) {
  console.log('[ok] DATABASE_URL is set in this shell');
  const host = String(process.env.DATABASE_URL).replace(/^.*@([^/?]+).*$/, '$1');
  console.log(`[ok] Host: ${host}`);
} else {
  console.log('[!] DATABASE_URL not set — create Supabase/Neon DB and add to .env + hosting');
}

console.log(`
Next steps (Neon → Supabase): lihat docs/MIGRATE_SUPABASE.md

Atau cutover dari SQLite:
  1. Copy production prisma/dev.db → prisma/backups/dev.db.prod-YYYYMMDD
  2. Create Supabase (or Neon) project → paste DATABASE_URL into .env
  3. npm run db:push
  4. npm run db:migrate:sqlite -- --sqlite prisma/backups/dev.db.prod-YYYYMMDD
  5. Set DATABASE_URL on hosting, deploy, smoke-test login + dashboard
  6. Keep old DB backup for several days
`);
