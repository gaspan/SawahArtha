/**
 * SQLite di memori dengan skema asli aplikasi, khusus untuk tes (butuh node:sqlite).
 */
import { DatabaseSync } from 'node:sqlite';
import { type SQLiteDatabase } from 'expo-sqlite';
import { initializeDatabase } from './init';

type Any = any;

export async function openTestDb(): Promise<SQLiteDatabase> {
  const raw = new DatabaseSync(':memory:');
  const db: Any = {
    execAsync: async (sql: string) => raw.exec(sql),
    getAllAsync: async (sql: string, p: Any[] = []) => raw.prepare(sql).all(...p).map((r) => ({ ...r })),
    getFirstAsync: async (sql: string, p: Any[] = []) => raw.prepare(sql).get(...p) ?? null,
    runAsync: async (sql: string, p: Any[] = []) => {
      const r = raw.prepare(sql).run(...p);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    withTransactionAsync: async (fn: () => Promise<void>) => {
      raw.exec('BEGIN');
      try { await fn(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  await initializeDatabase(db);
  return db;
}
