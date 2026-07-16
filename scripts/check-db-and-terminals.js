/**
 * LEGACY — SQLite-only debug helper.
 * App runtime now uses PostgreSQL via DATABASE_URL.
 */
const Database = require('better-sqlite3');
const fs = require('fs');
const db = new Database('./prisma/dev.db');
for (const t of ['AllocationCategory','BudgetAllocation','Account','Transaction','AccountTransfer']) {
  console.log('\n===', t, '===');
  try { console.log(db.prepare('PRAGMA table_info('+t+')').all().map(c=>c.name+':'+c.type).join(', ')); }
  catch(e){ console.error(e.stack||e); }
}
db.close();

// refresh terminal
const termDir='C:/Users/ridwa/.cursor/projects/c-Users-ridwa-gemini-antigravity-scratch-umkm-finance/terminals';
for (const f of fs.readdirSync(termDir)) {
  const t=fs.readFileSync(termDir+'/'+f,'utf8');
  console.log('\n====', f, 'len', t.length, '====');
  console.log(t.split(/\r?\n/).slice(0,12).join('\n'));
  const hits=t.split(/\r?\n/).filter(l=>/Dashboard API Error|Internal Server|500|logo|P2022|no such column/i.test(l));
  console.log('error-ish hits:', hits.length);
  hits.slice(-30).forEach(l=>console.log(l));
  console.log('--- last 30 lines ---');
  console.log(t.split(/\r?\n/).slice(-30).join('\n'));
}
