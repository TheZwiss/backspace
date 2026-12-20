import type Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

/** SQLite table rebuilds must disable FKs before Drizzle starts its transaction.
 * PRAGMA foreign_keys inside a transaction has no effect; otherwise dropping
 * messages would cascade-delete attachments, reactions and embeds. After the
 * migrations, PRAGMA foreign_key_check is compared against its pre-migration
 * state: a rebuild that orphans a referenced row fails the boot, while
 * orphans that pre-existed the migration are left to the operator.
 */
function fkViolations(sqlite: Database.Database): Array<{ table: string; from: string }> {
  return sqlite.pragma('foreign_key_check') as Array<{ table: string; from: string }>;
}

const key = (v: { table: string; from: string }) => `${v.table}:${v.from}`;

export function migrateSchema(sqlite: Database.Database, migrationsFolder: string): void {
  const foreignKeys = sqlite.pragma('foreign_keys', { simple: true });
  sqlite.pragma('foreign_keys = OFF');
  const before = new Set(fkViolations(sqlite).map(key));
  try {
    migrate(drizzle(sqlite), { migrationsFolder });
    const newViolations = fkViolations(sqlite).filter(v => !before.has(key(v)));
    if (newViolations.length > 0) {
      const detail = newViolations.slice(0, 5).map(v => `${v.table}: ${v.from}`).join('; ');
      throw new Error(`foreign_key_check failed after migration: ${detail}`);
    }
  } finally {
    sqlite.pragma(`foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
  }
}
