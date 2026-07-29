import * as SQLite from 'expo-sqlite';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function database() {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync('aturcuan-mobile.db').then(async (db) => {
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS cache_entries (
          scope TEXT NOT NULL,
          cache_key TEXT NOT NULL,
          json TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (scope, cache_key)
        );
        CREATE TABLE IF NOT EXISTS drafts (
          scope TEXT NOT NULL,
          draft_key TEXT NOT NULL,
          json TEXT NOT NULL,
          updated_at INTEGER NOT NULL,
          PRIMARY KEY (scope, draft_key)
        );
      `);
      return db;
    });
  }
  return databasePromise;
}

export async function readCached<T>(scope: string, key: string): Promise<{ value: T; updatedAt: number } | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ json: string; updated_at: number }>(
    'SELECT json, updated_at FROM cache_entries WHERE scope = ? AND cache_key = ?',
    [scope, key],
  );
  if (!row) return null;
  try {
    return { value: JSON.parse(row.json) as T, updatedAt: row.updated_at };
  } catch {
    return null;
  }
}

export async function writeCached(scope: string, key: string, value: unknown) {
  const db = await database();
  await db.runAsync(
    'INSERT OR REPLACE INTO cache_entries (scope, cache_key, json, updated_at) VALUES (?, ?, ?, ?)',
    [scope, key, JSON.stringify(value), Date.now()],
  );
}

export async function readDraft<T>(scope: string, key: string): Promise<T | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ json: string }>(
    'SELECT json FROM drafts WHERE scope = ? AND draft_key = ?',
    [scope, key],
  );
  if (!row) return null;
  try { return JSON.parse(row.json) as T; } catch { return null; }
}

export async function writeDraft(scope: string, key: string, value: unknown) {
  const db = await database();
  await db.runAsync(
    'INSERT OR REPLACE INTO drafts (scope, draft_key, json, updated_at) VALUES (?, ?, ?, ?)',
    [scope, key, JSON.stringify(value), Date.now()],
  );
}

export async function removeDraft(scope: string, key: string) {
  const db = await database();
  await db.runAsync('DELETE FROM drafts WHERE scope = ? AND draft_key = ?', [scope, key]);
}

export async function clearLocalScope(scope: string) {
  const db = await database();
  await Promise.all([
    db.runAsync('DELETE FROM cache_entries WHERE scope = ?', [scope]),
    db.runAsync('DELETE FROM drafts WHERE scope = ?', [scope]),
  ]);
}
