import type Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';

/**
 * The webhook branch shipped migration 0032 before merging dev's older 0032.
 * Drizzle's timestamp watermark would skip the push migration on those DBs.
 * Apply that one missing migration before resuming the normal migrator. Keep
 * the original timestamps so databases already running dev do not replay it.
 * Called after the normal pre-migration backup.
 */
export function reconcileWebhookMigrationHistory(db: Database.Database, migrationsFolder: string): void {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = '__drizzle_migrations'").get()) return;
  const migrations = readMigrationFiles({ migrationsFolder });
  const push = migrations.find(migration => migration.folderMillis === 1797542771294)!;
  const webhook = migrations.find(migration => migration.folderMillis === 1797681052074)!;
  const applied = db.prepare('SELECT 1 FROM __drizzle_migrations WHERE hash = ?');
  if (!applied.get(webhook.hash) || applied.get(push.hash)) return;
  db.transaction(() => {
    for (const sql of push.sql) db.exec(sql);
    db.prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)').run(push.hash, push.folderMillis);
  })();
}
