/**
 * LEGACY — SQLite-only ops helper.
 * App runtime now uses PostgreSQL via DATABASE_URL.
 * Keep only for inspecting old prisma/dev.db backups.
 */
const Database = require('better-sqlite3');
const db = new Database('prisma/dev.db');
const info = db
  .prepare(
    `UPDATE Company
     SET tutorialStep = 'DONE'
     WHERE tutorialStep = 'SETUP'
       AND id IN (SELECT companyId FROM Account)
       AND id IN (SELECT companyId FROM AllocationCategory WHERE kind = 'USER')`
  )
  .run();
console.log(info);
db.close();
