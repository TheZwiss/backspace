import type Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

/** SQLite table rebuilds must disable FKs before Drizzle starts its transaction.
 * PRAGMA foreign_keys inside a transaction has no effect; otherwise dropping
 * messages would cascade-delete attachments, reactions and embeds. Rebuild
 * migrations check foreign_key_check before commit so failures roll back.
 */
export function migrateSchema(sqlite: Database.Database, migrationsFolder: string): void {
  const foreignKeys = sqlite.pragma('foreign_keys', { simple: true });
  sqlite.pragma('foreign_keys = OFF');
  try {
    migrate(drizzle(sqlite), { migrationsFolder });
  } finally {
    sqlite.pragma(`foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
  }
}
