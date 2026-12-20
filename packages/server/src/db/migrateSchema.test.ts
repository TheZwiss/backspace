import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { migrateSchema } from './migrateSchema.js';

const migrationsFolder = path.resolve(import.meta.dirname, '../../drizzle');
let sqlite: Database.Database;

function applyUpTo(idx: number): void {
  const migrations = readMigrationFiles({ migrationsFolder }).slice(0, idx + 1);
  for (const migration of migrations) {
    for (const sql of migration.sql) sqlite.exec(sql);
    sqlite.prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)').run(migration.hash, migration.folderMillis);
  }
}

beforeEach(() => {
  sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec('CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, hash TEXT NOT NULL, created_at NUMERIC)');
  // Build the v1.13.0 baseline (migrations 0..0032): no webhooks table,
  // messages.user_id NOT NULL, no webhook column. 0033 is the pending
  // migration under test.
  applyUpTo(32);
  sqlite.exec(`
    INSERT INTO users (id, username, password_hash, created_at) VALUES ('owner', 'owner', '', 1);
    INSERT INTO spaces (id, name, owner_id, created_at) VALUES ('space', 'Space', 'owner', 1);
    INSERT INTO channels (id, space_id, name, type, created_at) VALUES ('channel', 'space', 'general', 'text', 1);
    INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES
      ('100', 'channel', 'owner', 'Build passed', 1),
      ('101', 'channel', 'owner', 'Thanks', 2);
    INSERT INTO messages (id, channel_id, user_id, reply_to_id, content, created_at) VALUES ('102', 'channel', 'owner', '100', 'Reply', 3);
    INSERT INTO attachments (id, message_id, uploader_id, filename, original_name, mimetype, size, created_at) VALUES ('att', '100', 'owner', '123.png', 'image.png', 'image/png', 1, 1);
    INSERT INTO reactions (id, message_id, user_id, emoji, created_at) VALUES ('reaction', '100', 'owner', '👍', 1);
    INSERT INTO embeds (id, message_id, url, embed_type, created_at) VALUES ('embed', '100', 'https://example.org', 'generic', 1);
  `);
});

afterEach(() => sqlite.close());

describe('0033 channel webhooks migration', () => {
  it('creates webhooks, rebuilds messages, preserves user data, and can restart', () => {
    for (let boot = 0; boot < 2; boot++) {
      migrateSchema(sqlite, migrationsFolder);

      // Pre-existing user-authored rows survive the rebuild with their identity.
      expect(sqlite.prepare("SELECT user_id, webhook, content FROM messages WHERE id = '101'").get())
        .toEqual({ user_id: 'owner', webhook: null, content: 'Thanks' });
      expect(sqlite.prepare("SELECT user_id, reply_to_id FROM messages WHERE id = '102'").get())
        .toEqual({ user_id: 'owner', reply_to_id: '100' });

      // Dependent records survive the rebuild (FK OFF during migration).
      for (const table of ['attachments', 'reactions', 'embeds']) {
        expect(sqlite.prepare(`SELECT message_id FROM ${table}`).all()).toEqual([{ message_id: '100' }]);
      }

      // The webhooks table exists with the token_seed column.
      const cols = sqlite.pragma('table_info("webhooks")') as Array<{ name: string }>;
      expect(cols.map(c => c.name)).toEqual(['id', 'channel_id', 'issuer_id', 'name', 'avatar_url', 'token_seed', 'created_at']);

      // messages has the new columns and the author CHECK constraint.
      const mcols = sqlite.pragma('table_info("messages")') as Array<{ name: string }>;
      expect(mcols.map(c => c.name)).toEqual(['id', 'channel_id', 'user_id', 'webhook', 'reply_to_id', 'content', 'type', 'edited_at', 'created_at']);
      const checks = sqlite.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'messages'").get() as { sql: string } | undefined;
      expect(checks?.sql).toMatch(/messages_author_check/);

      // FK enforcement is restored after migration.
      expect(sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
      expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    }

    // FK behavior still works after rebuilding the table: deleting the
    // parent cascades reactions and nulls reply_to_id.
    sqlite.prepare("DELETE FROM messages WHERE id = '100'").run();
    expect(sqlite.prepare("SELECT reply_to_id FROM messages WHERE id = '102'").get()).toEqual({ reply_to_id: null });
    expect(sqlite.prepare('SELECT id FROM reactions').all()).toEqual([]);
  });

  it('enforces exactly one author source and keeps system messages tied to users', () => {
    migrateSchema(sqlite, migrationsFolder);
    sqlite.exec(`
      INSERT INTO webhooks (id, channel_id, issuer_id, name, avatar_url, token_seed, created_at)
      VALUES ('hook', 'channel', 'owner', 'Builds', '/api/uploads/123.png', 'seed', 1);
    `);
    const webhookRef = JSON.stringify({ id: 'hook', name: 'Builds', avatarUrl: '/api/uploads/123.png', embeds: [] });
    const insert = sqlite.prepare("INSERT INTO messages (id, channel_id, user_id, webhook, type, created_at) VALUES (?, 'channel', ?, ?, ?, 1)");

    for (const [user, hook, type] of [[null, null, 'user'], ['owner', webhookRef, 'user'], [null, webhookRef, 'system']] as const) {
      expect(() => insert.run('invalid', user, hook, type)).toThrow(/messages_author_check/);
    }

    insert.run('user-message', 'owner', null, 'user');
    insert.run('system-message', 'owner', null, 'system');
    insert.run('webhook-message', null, webhookRef, 'user');

    // FK on user_id is still enforced.
    expect(() => insert.run('missing-user', 'missing', null, 'user')).toThrow(/FOREIGN KEY/);
  });

  it('throws when a rebuild orphans referenced rows', () => {
    // Copy the whole migrations folder so the journal stays valid, then make
    // 0033 also delete the owning user, orphaning user-authored messages while
    // FKs are off during the rebuild. The post-migration foreign_key_check
    // must catch that and throw.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'migrate-'));
    try {
      fs.cpSync(migrationsFolder, tmp, { recursive: true });
      const file = path.join(tmp, '0033_channel_webhooks.sql');
      const anchor = 'ALTER TABLE `__new_messages` RENAME TO `messages`;\n--> statement-breakpoint';
      const sql = fs.readFileSync(file, 'utf8');
      if (!sql.includes(anchor)) throw new Error('rename anchor missing');
      fs.writeFileSync(file, sql.replace(anchor, anchor + '\nDELETE FROM users;\n--> statement-breakpoint'));
      expect(() => migrateSchema(sqlite, tmp)).toThrow(/foreign_key_check failed/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('restores FK enforcement after the rebuild', () => {
    migrateSchema(sqlite, migrationsFolder);

    // FK on messages.user_id is now enforced: an insert pointing at a
    // missing user must fail.
    expect(() => sqlite.prepare("INSERT INTO messages (id, channel_id, user_id, content, created_at) VALUES ('x', 'channel', 'ghost', 'hi', 1)").run())
      .toThrow(/FOREIGN KEY/);

    // FK on messages.reply_to_id is still enforced: a reply to a missing
    // parent must fail.
    expect(() => sqlite.prepare("INSERT INTO messages (id, channel_id, user_id, reply_to_id, content, created_at) VALUES ('y', 'channel', 'owner', 'missing', 'hi', 1)").run())
      .toThrow(/FOREIGN KEY/);

    // FK on webhooks.issuer_id is enforced.
    expect(() => sqlite.prepare("INSERT INTO webhooks (id, channel_id, issuer_id, name, token_seed, created_at) VALUES ('h', 'channel', 'ghost', 'Builds', 'seed', 1)").run())
      .toThrow(/FOREIGN KEY/);

    expect(sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(sqlite.pragma('foreign_key_check')).toEqual([]);
  });
});
