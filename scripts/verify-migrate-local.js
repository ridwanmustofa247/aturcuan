/**
 * Local verification: spin up embedded Postgres, push schema, migrate SQLite data, verify counts.
 * Does not replace Neon production cutover — use this to validate the migration script.
 */
const path = require('path');
const { spawnSync } = require('child_process');
const EmbeddedPostgres = require('embedded-postgres').default;

const PORT = 55432;
const USER = 'postgres';
const PASSWORD = 'postgres';
const DB = 'aturcuan_migrate_test';
const databaseDir = path.resolve('.tmp-embedded-pg');

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
  });

  console.log('Initialising embedded Postgres...');
  await pg.initialise();
  await pg.start();
  await pg.createDatabase(DB);

  const url = `postgresql://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${DB}`;
  console.log('DATABASE_URL ready (local embedded)');

  const push = spawnSync('npx', ['prisma', 'db', 'push'], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: 'utf8',
    shell: true,
  });
  process.stdout.write(push.stdout || '');
  process.stderr.write(push.stderr || '');
  if (push.status !== 0) {
    throw new Error(`prisma db push failed with status ${push.status}`);
  }

  const migrate = spawnSync(
    'node',
    ['scripts/migrate-sqlite-to-postgres.js', '--sqlite', 'prisma/dev.db'],
    {
      env: { ...process.env, DATABASE_URL: url },
      encoding: 'utf8',
      shell: true,
    }
  );
  process.stdout.write(migrate.stdout || '');
  process.stderr.write(migrate.stderr || '');

  await pg.stop();

  if (migrate.status !== 0) {
    process.exit(migrate.status || 1);
  }
  console.log('\nLocal migration verification succeeded.');
}

main().catch(async (err) => {
  console.error(err);
  process.exit(1);
});
