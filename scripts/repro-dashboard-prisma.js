/**
 * LEGACY — was SQLite dashboard repro.
 * App runtime now uses PostgreSQL (DATABASE_URL + @prisma/adapter-pg).
 * Prefer reproducing against Neon/Postgres with src/lib/prisma.ts patterns.
 */
console.error(
  'LEGACY: scripts/repro-dashboard-prisma.js targets SQLite and is disabled after Postgres migration.\n' +
    'Use npm run db:push + app APIs against DATABASE_URL instead.'
);
process.exit(1);
