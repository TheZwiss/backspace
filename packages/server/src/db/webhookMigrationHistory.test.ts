import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasPendingMigrations } from './pendingMigrations.js';
import { reconcileWebhookMigrationHistory } from './webhookMigrationHistory.js';

const migrationsFolder = path.resolve(import.meta.dirname, '../../drizzle');

describe('merged webhook migration history', () => {
  it.each(['fresh', 'dev', 'webhooks', 'merged'] as const)('upgrades a %s database without losing data and can restart', (branch) => {
    const sqlite = new Database(':memory:');
    try {
      sqlite.pragma('foreign_keys = ON');
      if (branch !== 'fresh') {
        sqlite.exec('CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, hash TEXT NOT NULL, created_at NUMERIC)');
        for (const migration of readMigrationFiles({ migrationsFolder })) {
          const isPush = migration.folderMillis === 1797542771294;
          const isWebhook = migration.folderMillis === 1797681052074;
          if ((branch === 'dev' && isWebhook) || (branch === 'webhooks' && isPush)) continue;
          for (const sql of migration.sql) sqlite.exec(sql);
          const timestamp = branch === 'merged' && isPush ? 1797681052075 : migration.folderMillis;
          sqlite.prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)').run(migration.hash, timestamp);
        }
        sqlite.prepare('INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)').run('kept', 'kept', '', 1);
      }
      expect(hasPendingMigrations(sqlite, migrationsFolder)).toBe(branch !== 'merged');
      const db = drizzle(sqlite);
      for (let boot = 0; boot < 2; boot++) {
        reconcileWebhookMigrationHistory(sqlite, migrationsFolder);
        migrate(db, { migrationsFolder });
        expect(hasPendingMigrations(sqlite, migrationsFolder)).toBe(false);
        expect(() => sqlite.prepare('SELECT webhook FROM messages').all()).not.toThrow();
        expect(() => sqlite.prepare('SELECT * FROM webhooks').all()).not.toThrow();
        expect(() => sqlite.prepare('SELECT * FROM push_subscriptions').all()).not.toThrow();
        expect(() => sqlite.prepare('SELECT * FROM user_dm_pins').all()).not.toThrow();
        expect(() => sqlite.prepare('SELECT push_vapid_public_key, push_vapid_private_key FROM instance_settings').all()).not.toThrow();
        if (branch !== 'fresh') expect(sqlite.prepare("SELECT username FROM users WHERE id = 'kept'").get()).toEqual({ username: 'kept' });
      }
    } finally {
      sqlite.close();
    }
  });
});
