import * as SQLite from 'expo-sqlite';
import { DDL, REBUILD_FTS, SCHEMA_VERSION } from './schema';

let _db: SQLite.SQLiteDatabase | null = null;

export async function db(): Promise<SQLite.SQLiteDatabase> {
  if (_db) return _db;
  const handle = await SQLite.openDatabaseAsync('charlietrader.db');
  await handle.execAsync(DDL);
  await handle.runAsync(
    `INSERT INTO meta(key,value) VALUES('schema_version',?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
    String(SCHEMA_VERSION)
  );
  _db = handle;
  return handle;
}

export async function rebuildFts(): Promise<void> {
  const h = await db();
  await h.execAsync(REBUILD_FTS);
}

export async function getMeta(key: string): Promise<string | null> {
  const h = await db();
  const row = await h.getFirstAsync<{ value: string }>('SELECT value FROM meta WHERE key=?', key);
  return row?.value ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  const h = await db();
  await h.runAsync(
    `INSERT INTO meta(key,value) VALUES(?,?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
    key,
    value
  );
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const h = await db();
  const row = await h.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key=?', key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const h = await db();
  await h.runAsync(
    `INSERT INTO settings(key,value) VALUES(?,?)
       ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
    key,
    JSON.stringify(value)
  );
}

/** Test seam — lets unit tests point at a fresh in-memory database. */
export function __setDbForTests(handle: SQLite.SQLiteDatabase | null) {
  _db = handle;
}
